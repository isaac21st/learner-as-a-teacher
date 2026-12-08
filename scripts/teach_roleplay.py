"""Role-play practice for the students: the teacher (Qwen3-8B) writes short role-plays in the app's format, checked
objectively and by the teacher judging blind, and the students learn to play a part while keeping to a list of facts.

  write  - for each situation the teacher writes: the role the tutor plays, 5-7 facts (prices, times, rules), an
           opening line, and 6 turns. In one turn the learner asks about something the facts don't cover; the reply
           must say so politely, not invent an answer.
  check  - objective checks (language, length, no "I'm an AI", no repeated question), then the teacher, blind and with
           the two answer orders swapped, judges each reply against the facts. A conversation is cut at its first
           failing reply (the turns before it are still good examples).
  split  - one training row per kept reply, shaped exactly like the app's request: the system prompt (role + facts
           as a list + rules), then the last 5 messages ending with the learner's line. 10% of conversations are
           held out for `eval`.
  eval   - a student plays every held-out role-play and the app's own lesson role-plays (curriculum/<lang>.json),
           replying to the learner's lines at temperature 0.2 like the app. Scores: facts_ok (teacher judge),
           in_language, in_character, no_repeat, and good (all four).

  python scripts/teach_roleplay.py write|check|split|eval --lang en|zh [--n 300] [--adapter adapters/...]
Never uses Claude output: every line is written by the local teacher.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from teacher.common import DATA, STUDENT_MODEL, TEACHER_MODEL, Model, in_lang, parse_json, read_jsonl  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
HISTORY = 5  # the app server keeps the last 5 messages (ending with the learner's) after the system prompt

SITUATIONS = [
    "a patient at a doctor's office", "a customer at a pharmacy", "someone renting an apartment", "a hotel guest with a problem",
    "a customer returning a broken item", "a job candidate at an interview", "a tourist asking for directions",
    "a traveller buying a train ticket", "a customer opening a bank account", "a customer calling about a late delivery",
    "an employee giving an update in a team meeting", "a customer ordering at a restaurant", "a customer at a café",
    "a new member signing up at a gym", "a visitor at a museum ticket desk", "a customer at a phone shop",
    "a passenger checking in at an airport", "a customer at a hair salon booking an appointment",
    "a parent talking to a school office", "a customer at a dry cleaner", "a driver at a car repair shop",
    "a customer at a post office sending a package", "a student signing up for a language course",
    "a tenant reporting a problem to the building manager", "a customer at an electronics store",
    "a guest booking a table by phone", "an employee asking IT support for help", "a customer at a bakery ordering a cake",
    "a patient booking a dentist appointment", "someone buying tickets at a cinema", "a customer at a supermarket service desk",
    "a traveller at a car rental counter", "a new employee on the first day asking a coworker questions",
    "a customer at a furniture store asking about delivery", "someone joining a library", "a customer at a bike shop",
    "a guest checking out of a hotel", "a customer calling to change a flight", "a visitor at a tourist information office",
    "a customer at a flower shop ordering for an event", "someone booking a massage at a spa",
    "a customer asking a pharmacist about side effects", "a parent registering a child for swimming lessons",
    "a customer at an optician", "someone asking a neighbour about the building's rules",
    "a customer at a moving company getting a price", "a passenger asking a bus driver about the route",
    "a buyer at a market stall", "a customer at a phone company changing a plan", "a guest at a hotel asking about tours",
]

# Mandarin tutors focus on a visitor to Shanghai (the user's goal: get around Shanghai with some help). Most Mandarin
# role-plays come from this list; the rest from the general one above, so everyday skills are kept.
SHANGHAI = [
    "a foreign visitor who just landed at Pudong Airport asking how to get to the city centre",
    "a visitor buying a ticket for the Maglev train at Pudong Airport",
    "a visitor at a Shanghai metro station asking which line goes to the Bund",
    "a visitor at a metro ticket machine who needs help buying a ticket",
    "a visitor on the Shanghai metro asking another passenger where to change lines",
    "a visitor asking a metro worker which exit to take",
    "a visitor getting into a taxi in Shanghai and giving the hotel address",
    "a visitor whose taxi driver cannot find the hotel",
    "a visitor meeting a ride-hailing driver who called to ask where they are standing",
    "a hotel guest in Shanghai checking in with a passport",
    "a hotel guest in Shanghai asking the front desk for a restaurant nearby",
    "a hotel guest asking the front desk to write the hotel address in Chinese",
    "a visitor ordering soup dumplings at a small dumpling shop in Shanghai",
    "a visitor ordering pan-fried buns for breakfast at a street stall",
    "a visitor at a noodle shop who cannot eat spicy food",
    "a visitor with a peanut allergy ordering at a restaurant",
    "a visitor at a restaurant where you order by scanning a code, asking the waiter for help",
    "a visitor whose phone payment does not work and who wants to pay another way",
    "a visitor paying at a convenience store in Shanghai",
    "a visitor buying bubble tea and choosing sugar and ice",
    "a visitor asking where the nearest toilet is",
    "a visitor asking a stranger to take a photo at the Bund",
    "a visitor buying a ticket at the Oriental Pearl Tower",
    "a visitor at Yu Garden asking about opening hours and ticket prices",
    "a visitor asking for directions to Nanjing Road",
    "a visitor shopping at a market in Shanghai and bargaining for a lower price",
    "a visitor buying a gift at a tea shop and asking about the teas",
    "a visitor buying a phone SIM card or data plan",
    "a visitor whose phone battery is dying, asking where to rent a power bank",
    "a visitor at a pharmacy in Shanghai with a stomach ache",
    "a visitor who feels sick asking a hotel worker where the hospital is",
    "a visitor who lost their phone and is asking a police officer for help",
    "a visitor who left a bag in a taxi and calls for help",
    "a visitor at Shanghai Hongqiao Railway Station buying a train ticket to Suzhou",
    "a visitor at a railway station asking which gate their train leaves from",
    "a visitor asking a hotel worker about a day trip to a water town",
    "a visitor booking a table for dinner with a view of the river",
    "a visitor asking a shop assistant if they can try on clothes and if there is a bigger size",
    "a visitor returning to a shop because the item is broken",
    "a visitor at a museum in Shanghai asking about an English guide and lockers",
    "a visitor at a bus stop asking which bus goes to their hotel",
    "a visitor renting a shared bike for the first time and asking someone how it works",
    "a visitor chatting with a friendly local in a park who asks where they are from",
    "a visitor making small talk with a taxi driver about Shanghai",
    "a visitor asking a café worker for the wifi password",
    "a visitor checking out of a hotel and asking to keep their luggage for the afternoon",
    "a visitor at the airport check-in counter for a flight home",
    "a visitor who is lost at night and asks a shop owner how to get back to the hotel",
    "a visitor asking a waiter for the bill and whether they can split it",
    "a visitor ordering a local dish they have never tried and asking what is in it",
]
SHANGHAI_SHARE = 0.75


def pick_situation(rnd: random.Random, code: str) -> str:
    if code == "zh" and rnd.random() < SHANGHAI_SHARE:
        return rnd.choice(SHANGHAI)
    return rnd.choice(SITUATIONS)


ZH_RULE = ("回答要符合这些事实。只说简单、自然的中文（HSK 2–4），每次一到两句话。每次问一个新的问题，不要重复问过的问题。"
           "一直留在这个角色里，不要说你是AI，不要说英文。")
EN_RULE = ("Your answers must match these facts. Speak simple, natural English, one or two short sentences each time. "
           "Ask a new question each time; never repeat a question you already asked. Stay in this role the whole time. "
           "Never say you are an AI.")


def system_prompt(code: str, role: str, facts: list[str]) -> str:
    """Exactly the shape the app sends (see the lessons' roleplay.system)."""
    lines = "\n".join(f"- {f.strip()}" for f in facts)
    return f"你在扮演{role}。事实：\n{lines}\n{ZH_RULE}" if code == "zh" else f"You are playing {role}. Facts:\n{lines}\n{EN_RULE}"


SYS = "You are an expert language teacher who writes realistic practice role-plays for adult learners. Reply with JSON only."


def write_prompt(code: str, situation: str) -> str:
    if code == "zh":
        lang = ("Everything except the JSON keys must be in natural simplified Chinese (HSK 2-4), with no English words "
                "or Latin letters (write numbers as Chinese characters or digits).")
    else:
        lang = "Everything must be in simple, natural English for an adult learner."
    return (
        f"Write a role-play for a language app. The learner is {situation}; the tutor plays the other person.\n"
        f"{lang}\n"
        "Give:\n"
        "- role: who the tutor plays, a short phrase (e.g. a receptionist at a dental office).\n"
        "- facts: 5 to 7 short, specific facts the tutor must keep to (prices, times, places, rules, yes/no answers).\n"
        "- opening: the tutor's first line, one or two sentences, ending with a question.\n"
        "- turns: exactly 6 turns, each {\"learner\": ..., \"reply\": ...}. The learner writes short, simple, correct "
        "sentences and asks about most of the facts. In exactly ONE turn the learner asks about something the facts "
        "do not cover; that reply politely says the tutor doesn't know or will check, and invents nothing. Every other "
        "reply answers using the facts exactly. Each reply is one or two short sentences and usually ends with a NEW "
        "question (never one asked before). The tutor stays in role and never mentions being an AI.\n"
        'Reply as {"role": "...", "facts": ["..."], "opening": "...", "turns": [{"learner": "...", "reply": "..."}]}')


def path(code: str) -> Path:
    return DATA / "data" / f"roleplay_{code}.jsonl"


def cmd_write(a) -> None:
    rnd = random.Random(a.seed)
    jobs = [pick_situation(rnd, a.lang) for _ in range(a.n)]
    m = Model(TEACHER_MODEL)
    t0, kept = time.time(), 0
    for i in range(0, len(jobs), 32):
        part = jobs[i:i + 32]
        texts = m.generate([m.chat(write_prompt(a.lang, s), SYS) for s in part], temp=0.8, max_tokens=1400)
        with path(a.lang).open("a", encoding="utf-8") as f:
            for s, raw in zip(part, texts):
                d = parse_json(raw)
                if isinstance(d, dict):
                    kept += 1
                    f.write(json.dumps({"situation": s, **d}, ensure_ascii=False) + "\n")
        print(f"{i + len(part)}/{len(jobs)} prompts, {kept} role-plays parsed ({time.time() - t0:.0f}s)", flush=True)


# ---------------------------------------------------------------------------------------------- checks

_LATIN_WORD = re.compile(r"[A-Za-z]{2,}")
_OUT_OF_CHARACTER = re.compile(r"\b(?:I'?m|I am) an? (?:AI|artificial|language model|computer|chatbot|bot)\b|\bas an AI\b|"
                               r"language model|人工智能|我是(?:一个)?(?:机器人|程序|AI)", re.I)


def _questions(text: str) -> list[str]:
    return [re.sub(r"[\s，,。.！!]", "", q).lower() for q in re.findall(r"[^。.!！?？]*[?？]", text) if q.strip()]


def repeats(reply: str, earlier: list[str]) -> bool:
    """True if the reply asks a question the tutor already asked (the old students did this a lot)."""
    before = {q for e in earlier for q in _questions(e)}
    return any(q in before for q in _questions(reply))


def line_ok(text: str, code: str, reply: bool) -> str | None:
    text = str(text or "").strip()
    if not text:
        return "empty"
    if code == "zh" and _LATIN_WORD.search(text):
        return "Latin letters in Chinese"
    # English: a short "Sure." has no common words to count (share 0.5), so only clearly-other text fails
    if not in_lang(text, code, 0.9 if code == "zh" else 0.5):
        return "language"
    if reply and _OUT_OF_CHARACTER.search(text):
        return "breaks character"
    if reply and len(text) > (70 if code == "zh" else 260):
        return "reply too long"
    return None


def judge_prompts(m: Model, facts: list[str], learner: str, reply: str) -> list[str]:
    """Four prompts: (1) does the reply fit the facts, (2) does it add a detail the facts don't give. Each is asked with
    the answer letters both ways round; the reply passes only if all four say it's fine. Checked on 16 hand-made
    replies: (1) alone missed invented details ("parking is $50" when parking isn't in the facts), and asking
    "does it contradict" instead of (1) missed "all utilities are included" when electricity is not."""
    head = ("Facts the speaker must keep to:\n" + "\n".join(f"- {f}" for f in facts) +
            f"\n\nThe other person said: {learner}\nThe speaker replied: {reply}\n\n")
    tail = "\nAnswer with the letter only."
    q1 = (head + "Does the reply fit the facts? It does NOT fit if it contradicts a fact, or if it gives a specific detail "
          "(a number, time, price, place, name, or a yes/no rule) that is not in the facts. Saying politely that they "
          "don't know or will check is fine.\n")
    fits, bad = "The reply fits the facts", "The reply contradicts the facts or invents a detail"
    q2 = (head + "Does the reply state a specific detail (a number, price, time, date, place, name, or a yes/no answer "
          "about a rule or service) that is NOT given in the facts? Saying they don't know or will check is not a detail.\n")
    return [m.chat(q1 + f"A. {fits}\nB. {bad}" + tail), m.chat(q1 + f"A. {bad}\nB. {fits}" + tail),
            m.chat(q2 + "A. No\nB. Yes" + tail), m.chat(q2 + "A. Yes\nB. No" + tail)]


def judge(m: Model, items: list[tuple[list[str], str, str]]) -> list[bool]:
    prompts = [p for f, l, r in items for p in judge_prompts(m, f, l, r)]
    picks = m.pick_letter(prompts)
    # fine = "fits" and "no invented detail", each in both letter orders
    return [picks[4 * i] == 0 and picks[4 * i + 1] == 1 and picks[4 * i + 2] == 0 and picks[4 * i + 3] == 1
            for i in range(len(items))]


def cmd_check(a) -> None:
    rows = read_jsonl(path(a.lang))
    why: dict[str, int] = {}
    to_judge = []  # (row index, turn index, facts, learner, reply)
    for ri, d in enumerate(rows):
        d["ok_turns"] = 0
        facts = d.get("facts")
        turns = d.get("turns")
        if not (isinstance(d.get("role"), str) and isinstance(facts, list) and 4 <= len(facts) <= 9
                and all(isinstance(f, str) and f.strip() for f in facts) and isinstance(turns, list) and turns
                and isinstance(d.get("opening"), str)):
            why["format"] = why.get("format", 0) + 1
            d["cut"] = "format"
            continue
        if a.lang == "zh" and (_LATIN_WORD.search(d["role"] + "".join(facts)) or not in_lang(d["role"] + "".join(facts), "zh", 0.9)):
            why["facts not Chinese"] = why.get("facts not Chinese", 0) + 1
            d["cut"] = "facts not Chinese"
            continue
        if (p := line_ok(d["opening"], a.lang, True)):
            why[f"opening: {p}"] = why.get(f"opening: {p}", 0) + 1
            d["cut"] = f"opening: {p}"
            continue
        earlier = [d["opening"]]
        n = 0
        for t in turns:
            if not isinstance(t, dict):
                break
            p = line_ok(t.get("learner"), a.lang, False) or line_ok(t.get("reply"), a.lang, True)
            if not p and repeats(str(t["reply"]), earlier):
                p = "repeats a question"
            if p:
                why[p] = why.get(p, 0) + 1
                break
            earlier.append(str(t["reply"]))
            n += 1
        d["ok_turns"] = n
        for ti in range(n):
            to_judge.append((ri, ti, facts, str(turns[ti]["learner"]), str(turns[ti]["reply"])))
    m = Model(TEACHER_MODEL)
    verdicts = judge(m, [(f, l, r) for _, _, f, l, r in to_judge])
    first_bad: dict[int, int] = {}
    for (ri, ti, *_), ok in zip(to_judge, verdicts):
        if not ok:
            first_bad[ri] = min(first_bad.get(ri, 99), ti)
    for ri, ti in first_bad.items():
        rows[ri]["ok_turns"] = min(rows[ri]["ok_turns"], ti)
        why["judge: doesn't fit the facts"] = why.get("judge: doesn't fit the facts", 0) + 1
    with path(a.lang).open("w", encoding="utf-8") as f:
        for d in rows:
            f.write(json.dumps(d, ensure_ascii=False) + "\n")
    total = sum(len(d.get("turns") or []) for d in rows if isinstance(d.get("turns"), list))
    print(json.dumps({"role_plays": len(rows), "replies_kept": sum(d["ok_turns"] for d in rows), "of": total,
                      "judged": len(to_judge), "judge_failed": sum(1 for v in verdicts if not v),
                      "cut_at": dict(sorted(why.items(), key=lambda kv: -kv[1]))}, ensure_ascii=False))


# ---------------------------------------------------------------------------------------------- split

def rows_for(d: dict, code: str) -> list[dict]:
    system = system_prompt(code, d["role"], d["facts"])
    msgs = [{"role": "assistant", "content": d["opening"].strip()}]
    out = []
    for t in d["turns"][:d["ok_turns"]]:
        msgs.append({"role": "user", "content": str(t["learner"]).strip()})
        out.append({"messages": [{"role": "system", "content": system}] + msgs[-HISTORY:] +
                    [{"role": "assistant", "content": str(t["reply"]).strip()}]})
        msgs.append({"role": "assistant", "content": str(t["reply"]).strip()})
    return out


def cmd_split(a) -> None:
    rows = [d for d in read_jsonl(path(a.lang)) if d.get("ok_turns", 0) >= 2]
    rnd = random.Random(11)
    rnd.shuffle(rows)
    n_eval = max(10, len(rows) // 10)
    held, train = rows[:n_eval], rows[n_eval:]
    (DATA / "data" / f"roleplay_{a.lang}_eval.jsonl").write_text(
        "".join(json.dumps(d, ensure_ascii=False) + "\n" for d in held), encoding="utf-8")
    out = [r for d in train for r in rows_for(d, a.lang)]
    (DATA / "data" / f"roleplay_{a.lang}_rows.jsonl").write_text(
        "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in out), encoding="utf-8")
    print(f"{a.lang}: {len(train)} role-plays -> {len(out)} training rows; {len(held)} held out for eval")


# ---------------------------------------------------------------------------------------------- eval

def eval_cases(code: str) -> list[dict]:
    """Held-out teacher role-plays (6 turns, includes one question the facts don't cover) and the app's lessons."""
    cases = []
    for d in read_jsonl(DATA / "data" / f"roleplay_{code}_eval.jsonl"):
        cases.append({"src": "held_out", "role": d["role"], "facts": d["facts"], "opening": d["opening"],
                      "learner": [str(t["learner"]) for t in ({k.strip(): v for k, v in t.items()} for t in d["turns"][:6] if isinstance(t, dict)) if "learner" in t]})
    cur = json.loads((ROOT / "curriculum" / f"{code}.json").read_text(encoding="utf-8"))
    for u in cur["units"]:
        rp = u.get("roleplay")
        if not rp:
            continue
        head, body = rp["system"].split("\n", 1)
        facts = [l[2:] for l in body.split("\n") if l.startswith("- ")]
        role = re.sub(r"^(你在扮演|You are playing )", "", head).rstrip("。.：:").replace("事实", "").replace(" Facts", "").rstrip("。.：:")
        cases.append({"src": "app", "id": u["id"], "role": role, "facts": facts, "opening": rp["opening"]["text"],
                      "learner": [p.replace("……", "") for p in rp["phrases"]]})
    return cases


def cmd_eval(a) -> None:
    from mlx_lm.generate import batch_generate
    from mlx_lm.sample_utils import make_sampler

    cases = eval_cases(a.lang)
    st = Model(STUDENT_MODEL, adapter=(DATA / a.adapter) if a.adapter else None)
    t0 = time.time()
    convo = [[{"role": "assistant", "content": c["opening"]}] for c in cases]
    replies: list[list[str]] = [[] for _ in cases]
    for turn in range(max(len(c["learner"]) for c in cases)):
        live = [i for i, c in enumerate(cases) if turn < len(c["learner"])]
        prompts = []
        for i in live:
            convo[i].append({"role": "user", "content": cases[i]["learner"][turn]})
            msgs = [{"role": "system", "content": system_prompt(a.lang, cases[i]["role"], cases[i]["facts"])}] + convo[i][-HISTORY:]
            prompts.append(st.tok.encode(st.tok.apply_chat_template(msgs, add_generation_prompt=True, tokenize=False,
                                                                     date_string="26 Jul 2024"), add_special_tokens=False))
        outs = batch_generate(st.model, st.tok, prompts, max_tokens=120, sampler=make_sampler(temp=0.2, top_p=0.95),
                              completion_batch_size=16, prefill_batch_size=8).texts
        for i, o in zip(live, outs):
            o = " ".join(o.strip().split("\n")[:3])
            replies[i].append(o)
            convo[i].append({"role": "assistant", "content": o})
    del st
    tm = Model(TEACHER_MODEL)
    items = [(c["facts"], c["learner"][k], r) for c, rs in zip(cases, replies) for k, r in enumerate(rs)]
    facts_ok = judge(tm, items)
    rows, j = [], 0
    for c, rs in zip(cases, replies):
        earlier = [c["opening"]]
        for k, r in enumerate(rs):
            lang_ok = in_lang(r, a.lang, 0.8) and not (a.lang == "zh" and _LATIN_WORD.search(r))
            in_char = not _OUT_OF_CHARACTER.search(r)
            no_rep = not repeats(r, earlier)
            rows.append({"src": c["src"], "case": c.get("id", c["role"]), "learner": c["learner"][k], "reply": r,
                         "facts_ok": facts_ok[j], "in_language": lang_ok, "in_character": in_char, "no_repeat": no_rep,
                         "good": facts_ok[j] and lang_ok and in_char and no_rep})
            earlier.append(r)
            j += 1

    def score(sub):
        return {k: round(sum(r[k] for r in sub) / max(1, len(sub)), 3) for k in ("good", "facts_ok", "in_language", "in_character", "no_repeat")} | {"replies": len(sub)}

    name = f"roleplay_{a.lang}_{Path(a.adapter).name if a.adapter else 'base'}"
    summary = {"name": name, "all": score(rows), "app": score([r for r in rows if r["src"] == "app"]),
               "held_out": score([r for r in rows if r["src"] == "held_out"]), "seconds": round(time.time() - t0)}
    print(json.dumps(summary, ensure_ascii=False))
    (DATA / "evals").mkdir(exist_ok=True)
    (DATA / "evals" / f"{name}.json").write_text(json.dumps({"summary": summary, "rows": rows}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["write", "check", "split", "eval"])
    ap.add_argument("--lang", required=True, choices=["zh", "en"])
    ap.add_argument("--n", type=int, default=300)
    ap.add_argument("--seed", type=int, default=5)
    ap.add_argument("--adapter", default=None)
    a = ap.parse_args()
    {"write": cmd_write, "check": cmd_check, "split": cmd_split, "eval": cmd_eval}[a.cmd](a)

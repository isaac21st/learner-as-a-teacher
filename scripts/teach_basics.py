"""Beginner lessons (introductions and basic phrases): the teacher writes them, checks them, and builds training files.

Each teacher call covers one everyday situation and returns:
  talk      - 3 exchanges in the target language: an adult learner's line and the reply of a conversation partner who
              plays one fixed adult persona (PERSONA), in simple sentences, and asks a question back
  phrases   - 2 phrase lessons, asked in English ("How do I say ...?"): the phrase, its pinyin (Mandarin), meaning,
              when to use it, and an example sentence (+ pinyin)
  exercises - 2 "which reply fits?" questions with 4 options

check keeps only what passes: the right language; for Mandarin, every pinyin string must match the characters
(teacher/pinyin_check.py, from pypinyin); exercises must be answered the same way by the teacher blind, with the options
in a new order. The answers the student learns from are rendered from the checked fields in one fixed format.

  python scripts/teach_basics.py write|check|split --lang zh|en [--n 250]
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

from teacher.common import DATA, LETTERS, TEACHER_MODEL, Model, in_lang, options_block, parse_json, read_jsonl  # noqa: E402

# Everyday adult life: work, travel, errands, social life. (The first set had child-flavoured topics such as
# "meeting a new classmate" and a tutor told to say it is an AI, which gave replies like "I'm 10, do you like toys?".)
SITUATIONS = [
    "saying hello and asking how someone is", "telling your name and asking someone's name",
    "saying which country you are from", "talking about your job", "talking about what you studied",
    "saying where you live", "talking about your family", "talking about hobbies", "saying which languages you speak",
    "talking about the weekend", "talking about favourite food", "talking about the weather", "telling the time",
    "asking someone to repeat or speak slowly", "saying thank you and answering thanks", "apologising and answering",
    "asking for directions", "asking a price while shopping", "ordering at a restaurant", "meeting a new coworker",
    "the first day at a new job", "saying goodbye and see you later", "making plans to meet a friend after work",
    "giving a compliment", "introducing a colleague to someone", "talking about your city", "phone call greetings",
    "small talk with a coworker before a meeting", "scheduling a meeting", "asking a colleague for help with work",
    "checking in at a hotel", "booking a table at a restaurant", "taking a taxi", "buying a train ticket",
    "at the pharmacy", "making a doctor's appointment", "asking about renting an apartment", "talking about your commute",
    "at a networking event", "paying the bill and splitting it", "inviting a neighbour for coffee",
]
NAMES = {"zh": ["王明", "李华", "张伟", "陈静", "刘洋", "小红", "赵磊", "孙丽"],
         "en": ["Anna", "Leo", "Maria", "Sam", "Priya", "Tom", "Yuki", "Omar"]}

# The partner always plays the same adult, so its answers about itself stay consistent across lessons.
PERSONA = {
    "en": "Alex, a friendly adult in their thirties who works as a product designer in Chicago, commutes by train, and "
          "likes cooking and hiking",
    "zh": "林佳，三十多岁，在上海做产品设计师，每天坐地铁上班，喜欢做饭和爬山",
}

SYS = ("You are an expert, warm language teacher who writes beginner lessons. You write natively and correctly, "
       "never word-for-word translation. Reply with JSON only.")


def write_prompt(code: str, situation: str, name: str) -> str:
    if code == "zh":
        return (
            f"Write a beginner Mandarin Chinese lesson for an adult learner (work, travel, daily life) about: "
            f"{situation}. The learner is an adult called {name}.\n"
            "1. talk: 3 short exchanges, written ONLY in simplified Chinese characters (no pinyin, no English). In each, "
            "'learner' is something an adult beginner says; 'reply' is how the conversation partner answers, always "
            f"speaking as this adult: {PERSONA['zh']}. 1 to 3 simple sentences (HSK 1-2 level), natural, friendly but "
            "not childish, and it often asks a simple question back. It never says it is an AI or a program.\n"
            "2. phrases: 2 useful phrases for this situation. For each: 'english' (what a learner wants to say), "
            "'hanzi', 'pinyin' (tone marks, words separated by spaces, matching the characters exactly), 'meaning', "
            "'tip' (one English sentence on when to use it), 'example_hanzi' (a short sentence using it), "
            "'example_pinyin', 'example_english'.\n"
            "3. exercises: 2 questions in Chinese of the form 对方说：“...” 最合适的回答是：, each with 4 options in "
            "Chinese, exactly one fitting; give 'correct' as the option text.\n"
            'Reply as {"talk": [{"learner": "...", "reply": "..."}, ...], "phrases": [{...}, {...}], '
            '"exercises": [{"question": "...", "options": ["...","...","...","..."], "correct": "..."}, {...}]}')
    return (
        f"Write a beginner English lesson for an adult learner (work, travel, daily life) about: {situation}. The "
        f"learner is an adult called {name}.\n"
        "1. talk: 3 short exchanges in English. In each, 'learner' is something an adult beginner says (simple, may be "
        "a bit unnatural); 'reply' is how the conversation partner answers, always speaking as this adult: "
        f"{PERSONA['en']}. 1 to 3 simple, natural sentences (CEFR A1-A2), friendly but not childish, and it often asks "
        "a simple question back. It never says it is an AI or a program.\n"
        "2. phrases: 2 useful phrases for this situation. For each: 'question' (how a learner would ask for it, e.g. "
        "'How do I politely ask ...?'), 'phrase', 'meaning' (plain words), 'tip' (one sentence on when to use it, "
        "formal or casual), 'example' (a short dialogue line using it).\n"
        "3. exercises: 2 questions of the form Someone says: \"...\" The best reply is:, each with 4 options, exactly "
        "one fitting and natural; give 'correct' as the option text.\n"
        'Reply as {"talk": [{"learner": "...", "reply": "..."}, ...], "phrases": [{...}, {...}], '
        '"exercises": [{"question": "...", "options": ["...","...","...","..."], "correct": "..."}, {...}]}')


def path(code: str) -> Path:
    return DATA / "data" / f"basics_{code}.jsonl"


def cmd_write(a) -> None:
    have = read_jsonl(path(a.lang))
    rnd = random.Random(1000 + len(have))
    jobs = [(rnd.choice(SITUATIONS), rnd.choice(NAMES[a.lang])) for _ in range(a.n)]
    m = Model(TEACHER_MODEL)
    t0, kept = time.time(), 0
    for i in range(0, len(jobs), 32):
        part = jobs[i:i + 32]
        texts = m.generate([m.chat(write_prompt(a.lang, s, n), SYS) for s, n in part], temp=0.8, max_tokens=1400)
        with path(a.lang).open("a", encoding="utf-8") as f:
            for (s, n), raw in zip(part, texts):
                d = parse_json(raw)
                if isinstance(d, dict):
                    kept += 1
                    f.write(json.dumps({"situation": s, "name": n, **d}, ensure_ascii=False) + "\n")
        print(f"{i + len(part)}/{len(jobs)} prompts, {kept} lessons parsed ({time.time() - t0:.0f}s)", flush=True)


_LATIN_WORD = re.compile(r"[A-Za-z]{2,}")


# the tutor plays a person in practice talks; "I'm an AI, so I don't have an age" teaches the learner nothing
_OUT_OF_CHARACTER = re.compile(r"\b(?:I'?m|I am) an? (?:AI|artificial|language model|computer|chatbot|bot)\b|\bas an AI\b|"
                               r"language model|人工智能|我是(?:一个)?(?:机器人|程序)|"
                               r"\b(?:I'?m|I am) (?:[1-9]|1[0-7]|ten|eleven|twelve) years? old\b|\btoys?\b|"
                               r"我(?:今年)?(?:[一二三四五六七八九十]|十[一二三四五六七])岁|玩具", re.I)


def talk_ok(t: dict, code: str) -> str | None:
    if not isinstance(t, dict) or not str(t.get("learner", "")).strip() or not str(t.get("reply", "")).strip():
        return "format"
    if re.match(r"^\s*[^：:\s]{1,8}(?:问|说|asks|says)\s*[：:]", str(t["learner"])):
        return "narration in the learner line"
    for k in ("learner", "reply"):
        v = str(t[k])
        if code == "zh" and _LATIN_WORD.search(v):
            return "Latin letters in Chinese talk"
        if not in_lang(v, code, 0.9):
            return "language"
    if _OUT_OF_CHARACTER.search(str(t["reply"])):
        return "reply breaks character"
    if len(str(t["reply"])) > (120 if code == "zh" else 400):
        return "reply too long for a beginner"
    return None


def dict_pinyin(hanzi: str) -> str:
    """Pinyin for a Chinese phrase from pypinyin: syllables spaced, punctuation kept, first letter capitalised."""
    from pypinyin import Style, pinyin

    parts = []
    for seg in pinyin(hanzi, style=Style.TONE, errors=lambda x: list(x)):
        t = seg[0]
        if re.fullmatch(r"[，。！？、,.!?；;：:]", t):
            fw = {"，": ",", "。": ".", "！": "!", "？": "?", "、": ",", "；": ";", "：": ":"}.get(t, t)
            if parts:
                parts[-1] += fw
            continue
        if t.strip():
            parts.append(t)
    out = " ".join(parts)
    return out[:1].upper() + out[1:]


def phrase_ok(p: dict, code: str) -> str | None:
    from teacher.pinyin_check import check

    if not isinstance(p, dict):
        return "format"
    if code == "zh":
        need = ["english", "hanzi", "pinyin", "meaning", "tip", "example_hanzi", "example_pinyin", "example_english"]
        if any(not str(p.get(k, "")).strip() for k in need):
            return "missing field"
        if _LATIN_WORD.search(p["hanzi"] + p["example_hanzi"]) or not in_lang(p["hanzi"] + p["example_hanzi"], "zh", 0.95):
            return "hanzi not Chinese"
        for hk, pk in (("hanzi", "pinyin"), ("example_hanzi", "example_pinyin")):
            if check(p[hk], p[pk]):
                # the teacher's characters are usually right and its pinyin often is not ("Hěn xīnshǎng" for 很高兴):
                # take the pinyin from pypinyin instead, like looking it up in a dictionary
                p[pk + "_teacher"] = p[pk]
                p[pk] = dict_pinyin(p[hk])
                p["pinyin_repaired"] = True
        if not in_lang(p["tip"] + " " + p["example_english"] + " " + p["meaning"], "en", 0.7):
            return "English parts not English"
        return None
    need = ["question", "phrase", "meaning", "tip", "example"]
    if any(not str(p.get(k, "")).strip() for k in need):
        return "missing field"
    if not in_lang(" ".join(str(p[k]) for k in need), "en", 0.9):
        return "language"
    return None


def ex_ok(e: dict, code: str) -> str | None:
    if not isinstance(e, dict) or not isinstance(e.get("options"), list) or len(e["options"]) != 4:
        return "format"
    opts = [str(o).strip() for o in e["options"]]
    if len(set(opts)) != 4 or str(e.get("correct", "")).strip() not in opts:
        return "options"
    if not in_lang(str(e.get("question", "")) + " " + " ".join(opts), code, 0.8):
        return "language"
    return None


def cmd_check(a) -> None:
    lessons = read_jsonl(path(a.lang))
    why: dict[str, int] = {}
    blind = []
    rnd = random.Random(4)
    for li, d in enumerate(lessons):
        c = d["checked"] = {}
        for kind, fn in (("talk", talk_ok), ("phrases", phrase_ok), ("exercises", ex_ok)):
            items = d.get(kind) if isinstance(d.get(kind), list) else []
            for k, it in enumerate(items):
                r = fn(it, a.lang)
                c[f"{kind}{k}"] = r
                if r:
                    key = r.split(":")[0] if r.startswith("pinyin") else r
                    why[f"{kind}: {key}"] = why.get(f"{kind}: {key}", 0) + 1
                elif kind == "exercises":
                    opts = [str(o).strip() for o in it["options"]]
                    rnd.shuffle(opts)
                    blind.append((li, k, it["question"], opts, opts.index(str(it["correct"]).strip())))
    m = Model(TEACHER_MODEL)
    tail = "\n\n请只回答选项字母。" if a.lang == "zh" else "\n\nAnswer with the letter only."
    picks = m.pick_letter([m.chat(f"{q}\n{options_block(o)}{tail}") for _, _, q, o, _ in blind])
    for (li, k, _, _, ci), p in zip(blind, picks):
        if p != ci:
            lessons[li]["checked"][f"exercises{k}"] = "teacher disagrees blind"
            why["exercises: teacher disagrees blind"] = why.get("exercises: teacher disagrees blind", 0) + 1
    with path(a.lang).open("w", encoding="utf-8") as f:
        for d in lessons:
            f.write(json.dumps(d, ensure_ascii=False) + "\n")
    kept = {k: sum(1 for d in lessons for key, v in d["checked"].items() if key.startswith(k) and v is None)
            for k in ("talk", "phrases", "exercises")}
    total = {k: sum(1 for d in lessons for key in d["checked"] if key.startswith(k)) for k in ("talk", "phrases", "exercises")}
    repaired = sum(1 for d in lessons for p in (d.get("phrases") or []) if isinstance(p, dict) and p.get("pinyin_repaired"))
    print(json.dumps({"lessons": len(lessons), "kept": kept, "of": total, "pinyin_repaired": repaired,
                      "dropped": dict(sorted(why.items(), key=lambda kv: -kv[1]))}, ensure_ascii=False))


def render_phrase(p: dict, code: str) -> tuple[str, str]:
    if code == "zh":
        q = f"How do I say “{p['english'].strip()}” in Mandarin?"
        ans = (f"{p['hanzi'].strip()} ({p['pinyin'].strip()}) means “{p['meaning'].strip()}”.\n"
               f"{p['tip'].strip()}\n"
               f"Example: {p['example_hanzi'].strip()} ({p['example_pinyin'].strip()}) – {p['example_english'].strip()}")
        return q, ans
    return p["question"].strip(), (f"You can say: “{p['phrase'].strip()}” – {p['meaning'].strip()}\n{p['tip'].strip()}\n"
                                   f"Example: {p['example'].strip()}")


def cmd_split(a) -> None:
    from teacher.pinyin_check import check  # noqa: F401  (pinyin drills use the checked phrases)

    lessons = read_jsonl(path(a.lang))
    rnd = random.Random(8)
    rnd.shuffle(lessons)
    n_val = max(5, len(lessons) // 12)
    out: dict[str, list] = {"valid": [], "train": []}
    counts: dict[str, int] = {}
    tail = "\n\n请只回答选项字母。" if a.lang == "zh" else "\n\nAnswer with the letter only."
    for i, d in enumerate(lessons):
        part = out["valid" if i < n_val else "train"]
        c = d.get("checked", {})

        def add(kind, user, assistant):
            part.append({"messages": [{"role": "user", "content": user}, {"role": "assistant", "content": assistant}]})
            counts[kind] = counts.get(kind, 0) + 1

        for k, t in enumerate(d.get("talk") or []):
            if c.get(f"talk{k}") is None and f"talk{k}" in c:
                add("talk", t["learner"].strip(), t["reply"].strip())
        for k, p in enumerate(d.get("phrases") or []):
            if c.get(f"phrases{k}") is None and f"phrases{k}" in c:
                add("phrase", *render_phrase(p, a.lang))
                if a.lang == "zh":
                    add("pinyin", f"Write the pinyin with tone marks for “{p['hanzi'].strip()}”. Reply with the pinyin only.",
                        p["pinyin"].strip())
        for k, e in enumerate(d.get("exercises") or []):
            if c.get(f"exercises{k}") is None and f"exercises{k}" in c:
                opts = [str(o).strip() for o in e["options"]]
                rnd.shuffle(opts)
                add("exercise", f"{e['question'].strip()}\n{options_block(opts)}{tail}",
                    LETTERS[opts.index(str(e["correct"]).strip())])
    folder = DATA / "data" / f"train_basics_{a.lang}"
    folder.mkdir(parents=True, exist_ok=True)
    for name, rows in out.items():
        rnd.shuffle(rows)
        with (folder / f"{name}.jsonl").open("w", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"{a.lang}: {len(out['train'])} train, {len(out['valid'])} valid; by kind {counts}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["write", "check", "split"])
    ap.add_argument("--lang", required=True, choices=["zh", "en"])
    ap.add_argument("--n", type=int, default=250)
    a = ap.parse_args()
    {"write": cmd_write, "check": cmd_check, "split": cmd_split}[a.cmd](a)

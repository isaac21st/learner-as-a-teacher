"""The teacher (Qwen3-8B) writes lessons in one language and checks them before a student may learn from them.

  write  - short passages on varied topics, each with two multiple-choice questions (answer + one-sentence
           explanation) and one open question with a model answer, all in the target language.
  check  - keeps only what passes: the right language everywhere; four distinct options; and the teacher, asked again
           blind (without the key, options in a new order), picks the same answer. A question the teacher cannot
           answer consistently is ambiguous or wrong, and is dropped.
  split  - chat-format train/valid files for mlx_lm.lora (answer letters shuffled so no letter is favoured).

No Belebele text is ever shown to the teacher: it is only the test.

  python scripts/teach.py write|check|split --lang zh [--n 240]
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

from teacher.common import (DATA, LANGS, LETTERS, TEACHER_MODEL, Model, in_lang, options_block,  # noqa: E402
                            parse_json, read_jsonl)

TOPICS = """city transport; a regional festival; volcanoes; honeybees; the history of printing; a small business;
vaccines; rainforests; a famous bridge; ocean tides; space probes; tea cultivation; a sports rule; recycling;
earthquakes; a museum visit; desert travel; coral reefs; the immune system; ancient trade routes; a national park;
birds that migrate; electric cars; a cooking technique; mountain climbing safety; photosynthesis; a music instrument;
a train journey; river floods; the first airplanes; hotel booking tips; a local election; wind power; sleep and
health; a painter's career; island ecosystems; a science experiment; a hiking trail; dinosaurs; the stock market for
beginners; a public library; snow storms; a children's game; water purification; a historical battle; moon phases;
a language's writing system; volunteering; street food; a scientific discovery; online safety; a wildlife rescue;
an old castle; solar eclipses; a marathon; farming seasons; a dance tradition; glaciers; a pharmacy visit;
astronomy for amateurs; a shipwreck; a robot competition; caves; a wedding custom; nutrition labels""".replace("\n", " ")
TOPICS = [t.strip() for t in TOPICS.split(";") if t.strip()]
KINDS = ["a news report", "a travel guide entry", "an encyclopedia paragraph", "a how-to guide for young readers",
         "a short history note", "a science explainer"]

WRITE_SYS = ("You are an expert language teacher who writes reading-comprehension lessons. You write natively and "
             "naturally in the requested language, never translating word for word. Reply with JSON only.")


def write_prompt(L, topic: str, kind: str) -> str:
    size = "150 to 250 Chinese characters" if L.code == "zh" else "90 to 150 words"
    return (f"Write one reading lesson entirely in {L.name} ({L.native}).\n"
            f"1. passage: {kind} about {topic}, {size}, with concrete details (names, numbers, places, causes).\n"
            "2. mcq: two multiple-choice questions about the passage. Each has exactly four options; exactly one is "
            "correct and can be found or inferred from the passage alone; the wrong options are plausible. Mix "
            "question types (a detail, an inference, the main idea, or 'which is NOT true'). Give the correct option "
            "as its text (not a letter) and a one-sentence explanation that does not mention option letters.\n"
            "3. open: one open question about the passage with a one- or two-sentence answer.\n"
            f"Everything (passage, questions, options, explanations, answers) must be in {L.name}.\n"
            'Reply as {"passage": "...", "mcq": [{"question": "...", "options": ["...","...","...","..."], '
            '"correct": "<the correct option text>", "explanation": "..."}, {...}], '
            '"open": {"question": "...", "answer": "..."}}')


def lessons_path(code: str) -> Path:
    return DATA / "data" / f"lessons_{code}.jsonl"


def cmd_write(a) -> None:
    L = LANGS[a.lang]
    have = read_jsonl(lessons_path(a.lang))
    rnd = random.Random(100 + len(have))
    jobs = [(rnd.choice(TOPICS), rnd.choice(KINDS)) for _ in range(a.n)]
    m = Model(TEACHER_MODEL)
    t0, kept = time.time(), 0
    for i in range(0, len(jobs), 32):
        part = jobs[i:i + 32]
        texts = m.generate([m.chat(write_prompt(L, t, k), WRITE_SYS) for t, k in part], temp=0.8, max_tokens=1200)
        with lessons_path(a.lang).open("a", encoding="utf-8") as f:
            for (topic, kind), raw in zip(part, texts):
                d = parse_json(raw)
                if d:
                    kept += 1
                    f.write(json.dumps({"topic": topic, "kind": kind, **d}, ensure_ascii=False) + "\n")
        print(f"{i + len(part)}/{len(jobs)} prompts, {kept} lessons parsed ({time.time() - t0:.0f}s)", flush=True)


def _mcq_ok(q: dict, code: str) -> str | None:
    opts = q.get("options")
    if not isinstance(opts, list) or len(opts) != 4 or not all(isinstance(o, str) and o.strip() for o in opts):
        return "options"
    if len({o.strip() for o in opts}) != 4:
        return "duplicate options"
    if str(q.get("correct", "")).strip() not in [o.strip() for o in opts]:
        return "correct not an option"
    expl = str(q.get("explanation", ""))
    if re.search(r"(?:\b(?:option|opción|opcion)\s*[A-D]\b|选项\s*[A-D]|\b[A-D]\)|\([A-D]\))", expl, re.I):
        return "explanation names a letter"
    if not (in_lang(q.get("question", ""), code) and in_lang(" ".join(opts), code, 0.6) and in_lang(expl, code)):
        return "language"
    return None


def cmd_check(a) -> None:
    L = LANGS[a.lang]
    lessons = read_jsonl(lessons_path(a.lang))
    why: dict[str, int] = {}
    cands = []  # (lesson index, mcq index, shuffled options, correct index)
    rnd = random.Random(5)
    for li, d in enumerate(lessons):
        d["checked"] = {"passage": in_lang(str(d.get("passage", "")), a.lang)}
        op = d.get("open") or {}
        d["checked"]["open"] = (d["checked"]["passage"] and isinstance(op, dict)
                                and in_lang(str(op.get("question", "")), a.lang) and in_lang(str(op.get("answer", "")), a.lang))
        for qi, q in enumerate(d.get("mcq") or []):
            r = "passage language" if not d["checked"]["passage"] else (_mcq_ok(q, a.lang) if isinstance(q, dict) else "format")
            d["checked"][f"mcq{qi}"] = r
            if r:
                why[r] = why.get(r, 0) + 1
                continue
            opts = [o.strip() for o in q["options"]]
            rnd.shuffle(opts)
            cands.append((li, qi, opts, opts.index(q["correct"].strip())))
    m = Model(TEACHER_MODEL)
    prompts = [m.chat(L.mcq.format(passage=lessons[li]["passage"], question=lessons[li]["mcq"][qi]["question"],
                                   options=options_block(opts))) for li, qi, opts, _ in cands]
    picks = m.pick_letter(prompts)
    agree = 0
    for (li, qi, _, ci), p in zip(cands, picks):
        if p == ci:
            agree += 1
        else:
            lessons[li]["checked"][f"mcq{qi}"] = "teacher disagrees with its own key"
            why["teacher disagrees with its own key"] = why.get("teacher disagrees with its own key", 0) + 1
    with lessons_path(a.lang).open("w", encoding="utf-8") as f:
        for d in lessons:
            f.write(json.dumps(d, ensure_ascii=False) + "\n")
    n_mcq = sum(len(d.get("mcq") or []) for d in lessons)
    print(json.dumps({"lessons": len(lessons), "passages_ok": sum(d["checked"]["passage"] for d in lessons),
                      "open_ok": sum(bool(d["checked"]["open"]) for d in lessons), "mcq": n_mcq,
                      "mcq_ok": agree, "dropped": why}, ensure_ascii=False))


def cmd_split(a) -> None:
    L = LANGS[a.lang]
    lessons = [d for d in read_jsonl(lessons_path(a.lang)) if d.get("checked", {}).get("passage")]
    rnd = random.Random(9)
    rnd.shuffle(lessons)
    n_val = max(4, len(lessons) // 10)
    out = {"valid": [], "train": []}
    for k, d in enumerate(lessons):
        part = out["valid" if k < n_val else "train"]
        for qi, q in enumerate(d.get("mcq") or []):
            if d["checked"].get(f"mcq{qi}") is not None:
                continue
            opts = [o.strip() for o in q["options"]]
            rnd.shuffle(opts)
            letter = LETTERS[opts.index(q["correct"].strip())]
            part.append({"messages": [
                {"role": "user", "content": L.mcq.format(passage=d["passage"], question=q["question"],
                                                         options=options_block(opts))},
                {"role": "assistant", "content": f"{letter}\n{q['explanation'].strip()}"}]})
        if d["checked"].get("open"):
            part.append({"messages": [
                {"role": "user", "content": L.open.format(passage=d["passage"], question=d["open"]["question"])},
                {"role": "assistant", "content": d["open"]["answer"].strip()}]})
    folder = DATA / "data" / f"train_{a.lang}"
    folder.mkdir(parents=True, exist_ok=True)
    for name, rows in out.items():
        rnd.shuffle(rows)
        with (folder / f"{name}.jsonl").open("w", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    letters = [r["messages"][1]["content"][0] for r in out["train"] if r["messages"][1]["content"][:1] in LETTERS
               and r["messages"][1]["content"][1:2] == "\n"]
    print(f"{a.lang}: {len(out['train'])} train, {len(out['valid'])} valid; answer letters "
          f"{ {x: letters.count(x) for x in LETTERS} }")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["write", "check", "split"])
    ap.add_argument("--lang", required=True, choices=list(LANGS))
    ap.add_argument("--n", type=int, default=240)
    a = ap.parse_args()
    {"write": cmd_write, "check": cmd_check, "split": cmd_split}[a.cmd](a)

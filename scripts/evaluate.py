"""Score a model on one language with Belebele (never used for training).

  understanding : 899 reading-comprehension questions, 4 options each; the model's most likely first letter is its
                  answer (chance = 25%).
  answers_in_lang: on 60 of those passages the question is asked open-ended in the language; share of replies that
                  are actually written in that language (lang_share >= 0.8).

  python scripts/evaluate.py --lang zh [--model teacher|student] [--adapter adapters/zh_r1] [--limit 300]
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from teacher.common import (DATA, LANGS, STUDENT_MODEL, TEACHER_MODEL, Model, in_lang, lang_share,  # noqa: E402
                            options_block, read_jsonl)


def belebele(code: str) -> list[dict]:
    return read_jsonl(DATA / "data/belebele/data" / f"{LANGS[code].belebele}.jsonl")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True, choices=list(LANGS))
    ap.add_argument("--model", default="student", choices=["student", "teacher"])
    ap.add_argument("--adapter", default=None)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--open-n", type=int, default=60)
    a = ap.parse_args()
    L = LANGS[a.lang]
    m = Model(TEACHER_MODEL if a.model == "teacher" else STUDENT_MODEL,
              adapter=(DATA / a.adapter) if a.adapter else None)
    rows = belebele(a.lang)
    if a.limit:
        rows = rows[:: max(1, len(rows) // a.limit)][: a.limit]
    t0 = time.time()
    prompts = [m.chat(L.mcq.format(passage=r["flores_passage"], question=r["question"],
                                   options=options_block([r[f"mc_answer{i}"] for i in range(1, 5)]))) for r in rows]
    picks = m.pick_letter(prompts)
    correct = sum(p == int(r["correct_answer_num"]) - 1 for p, r in zip(picks, rows))
    # open-ended: one question per distinct passage
    seen, open_rows = set(), []
    for r in rows:
        if r["flores_passage"] not in seen:
            seen.add(r["flores_passage"])
            open_rows.append(r)
    open_rows = open_rows[: a.open_n]
    replies = m.generate([m.chat(L.open.format(passage=r["flores_passage"], question=r["question"])) for r in open_rows],
                         temp=0.0, max_tokens=120)
    ok = [in_lang(t, a.lang) for t in replies]
    name = f"{a.lang}_{a.model}_{Path(a.adapter).name if a.adapter else 'base'}"
    summary = {"name": name, "lang": a.lang, "n": len(rows), "understanding": round(correct / len(rows), 3),
               "answers_in_lang": round(sum(ok) / max(1, len(ok)), 3), "open_n": len(ok),
               "seconds": round(time.time() - t0)}
    print(json.dumps(summary))
    (DATA / "evals").mkdir(exist_ok=True)
    (DATA / "evals" / f"{name}.json").write_text(json.dumps(
        {"summary": summary, "open": [{"q": r["question"], "reply": t, "share": round(lang_share(t, a.lang), 2)}
                                      for r, t in zip(open_rows, replies)]}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()

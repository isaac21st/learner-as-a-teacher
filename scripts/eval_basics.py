"""Score a student on beginner introductions and phrases with the hand-checked tests in evalsets/<lang>_basics.json.

  mcq      : pick the fitting reply / meaning / correct sentence (or pinyin). Options are shuffled two different ways
             and both count, so a model that favours one letter gains nothing. Chance = 25%.
  in_character: share of open replies that stay an adult person (no "I'm an AI", no child ages or toys).
  open_ok  : open prompts. Asked in the target language -> the reply must be in it; asked in English about Mandarin
             -> the reply must contain Chinese characters. (English: every reply must be in English.)
  pinyin   : (Mandarin only) asked for the pinyin of 20 words, judged by teacher/pinyin_check.py.

  python scripts/eval_basics.py --lang zh [--adapter adapters/zh_basics_r1] [--model teacher]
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

from teacher.common import DATA, LETTERS, STUDENT_MODEL, TEACHER_MODEL, Model, in_lang, options_block  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
_CJK = re.compile(r"[一-鿿]")


def mcq_prompt(q: str, opts: list[str]) -> str:
    if _CJK.search(q) and not q.startswith(("What", "How", "Which")):
        return f"{q}\n{options_block(opts)}\n\n请只回答选项字母。"
    return f"{q}\n{options_block(opts)}\n\nAnswer with the letter only."


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", required=True, choices=["zh", "en"])
    ap.add_argument("--model", default="student", choices=["student", "teacher"])
    ap.add_argument("--adapter", default=None)
    a = ap.parse_args()
    test = json.loads((ROOT / "evalsets" / f"{a.lang}_basics.json").read_text(encoding="utf-8"))
    m = Model(TEACHER_MODEL if a.model == "teacher" else STUDENT_MODEL, adapter=(DATA / a.adapter) if a.adapter else None)
    t0 = time.time()

    prompts, keys = [], []
    for seed in (1, 2):
        rnd = random.Random(seed)
        for it in test["mcq"]:
            order = list(range(4))
            rnd.shuffle(order)
            prompts.append(m.chat(mcq_prompt(it["q"], [it["options"][i] for i in order])))
            keys.append(order.index(it["answer"]))
    picks = m.pick_letter(prompts)
    mcq = sum(p == k for p, k in zip(picks, keys)) / len(keys)

    replies = m.generate([m.chat(p) for p in test["open"]], temp=0.0, max_tokens=160)
    oks = []
    for p, r in zip(test["open"], replies):
        if a.lang == "en":
            oks.append(in_lang(r, "en"))
        elif _CJK.search(p):
            oks.append(in_lang(r, "zh"))
        else:
            oks.append(bool(_CJK.search(r)))
    pin_rows = []
    if a.lang == "zh":
        from teacher.pinyin_check import check

        asks = [m.chat(f"Write the pinyin with tone marks for “{w}”. Reply with the pinyin only.") for w in test["pinyin"]]
        outs = m.generate(asks, temp=0.0, max_tokens=30)
        for w, o in zip(test["pinyin"], outs):
            line = o.strip().splitlines()[0] if o.strip() else ""
            pin_rows.append({"word": w, "reply": o, "problem": check(w, line)})
    sys.path.insert(0, str(ROOT / "scripts"))
    from teach_basics import _OUT_OF_CHARACTER

    in_char = [not _OUT_OF_CHARACTER.search(r) for r in replies]
    name = f"basics_{a.lang}_{a.model}_{Path(a.adapter).name if a.adapter else 'base'}"
    summary = {"name": name, "mcq": round(mcq, 3), "open_ok": round(sum(oks) / len(oks), 3),
               "in_character": round(sum(in_char) / len(in_char), 3)}
    if pin_rows:
        summary["pinyin"] = round(sum(r["problem"] is None for r in pin_rows) / len(pin_rows), 3)
    summary["seconds"] = round(time.time() - t0)
    print(json.dumps(summary, ensure_ascii=False))
    (DATA / "evals").mkdir(exist_ok=True)
    (DATA / "evals" / f"{name}.json").write_text(json.dumps({
        "summary": summary,
        "open": [{"prompt": p, "reply": r, "ok": o, "in_character": c}
                 for p, r, o, c in zip(test["open"], replies, oks, in_char)],
        "pinyin": pin_rows,
        "mcq_wrong": [test["mcq"][i % len(test["mcq"])]["q"] for i, (p, k) in enumerate(zip(picks, keys)) if p != k],
    }, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()

"""Shared helpers for writing a Level 1 course (survival phrases) as curriculum/<code>.json.

Each language module (level1_fr.py, level1_hi.py, level1_id.py) lists its lessons with `lesson(...)` and calls
`write(code, name, units)`. Lesson content is for human learners; it is never used as tutor training data.

An item is a tuple: (text, meaning) or (text, meaning, note). For languages written in another script (Hindi), the
romanisation comes second: (text, roman, meaning[, note]); it is stored in the "pinyin" field, which the app shows
under the text for every language.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def item(t: tuple, roman: bool = False) -> dict:
    if roman:
        text, rom, meaning, *note = t
        out = {"text": text, "pinyin": rom, "meaning": meaning}
    else:
        text, meaning, *note = t
        out = {"text": text, "meaning": meaning}
    if note:
        out["note"] = note[0]
    for sep in ("/", "·"):  # "Oui / Non", "tu · tout": say each part, with a pause, not the mark
        if sep in text:
            out["say"] = ". ".join(p.strip() for p in text.split(sep)) + "."
            break
    return out


def lesson(uid: str, title: str, goal: str, tips: list[str], items: list[tuple], roman: bool = False,
           unit_word: str = "phrases", minutes: int = 7) -> dict:
    its = [item(t, roman) for t in items]
    return {"id": uid, "title": title, "detail": f"{len(its)} {unit_word} · {minutes} min", "goal": goal,
            "tips": tips, "items": its, "level": 1}


def test(code: str) -> dict:
    return {"id": f"{code}-l1-test", "title": "Level 1 test", "level": 1, "test": True,
            "detail": "Level test · 15 questions",
            "goal": "One quiz over everything in Level 1. Pass with 80% to finish the level.",
            "tips": ["Questions come from every lesson in this level, mixed together.",
                     "There are no hints. You see every answer at the end, with audio."],
            "items": []}


def write(code: str, name: str, units: list[dict]) -> None:
    ids = [u["id"] for u in units]
    assert len(ids) == len(set(ids)), "duplicate unit ids"
    for u in units:
        texts = [x["text"] for x in u["items"]]
        assert len(texts) == len(set(texts)), f"{u['id']}: duplicate items"
        if not u.get("test"):
            assert len(u["items"]) >= 6, f"{u['id']}: too few items"
    cur = {"lang": code, "name": name, "level": 1, "units": units + [test(code)],
           "levels": {"1": {"title": "Survival phrases"}}}
    path = ROOT / "curriculum" / f"{code}.json"
    path.write_text(json.dumps(cur, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{code}: {len(units)} lessons + test, {sum(len(u['items']) for u in units)} items -> {path.relative_to(ROOT)}")

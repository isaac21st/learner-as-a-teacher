"""Turn curriculum/<lang>.json into lessons the UI can load, with audio in a woman's and a man's voice, at full, 0.75x and 0.5x speed, for every item.

  python scripts/make_audio.py [--ui "Website Analysis"] [--lang en zh]

Writes, inside the UI folder's public/ (served at the site root):
  lessons/<lang>.json       the curriculum plus "audio": {"woman"|"man": {"normal"|"0.75"|"0.5": url}} on every
                            item, example word and conversation line, and "tiles" on sentence-builder items
  audio/<lang>/<key>.m4a    the sound files (re-runs only make what is new or changed)
Mandarin pinyin is checked against the dictionary first; any mistake stops the build.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from teacher.audio import GENDERS, speak_all_speeds  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def lines_of(u: dict) -> list[dict]:
    """Everything in a unit that gets a recording: items, their example words, and conversation lines."""
    out = []
    for it in u["items"]:
        out += [it] + ([it["word"]] if "word" in it else [])
    return out + u.get("dialogue", {}).get("lines", []) + ([u["roleplay"]["opening"]] if "roleplay" in u else [])


def all_units(cur: dict) -> list[dict]:
    """The units, plus the show-this cards (a top-level "show" list) as one more unit, so they're checked and voiced."""
    return cur["units"] + ([{"id": "show", "items": cur["show"]}] if cur.get("show") else [])


def check_pinyin(cur: dict) -> list[str]:
    from teacher.pinyin_check import check

    errs = []
    for u in all_units(cur):
        for x in lines_of(u):
            if (p := check(x["text"], x.get("pinyin", ""))):
                errs.append(f"{u['id']}: {x['text']} '{x.get('pinyin')}': {p}")
    return errs


def make_tiles(code: str, cur: dict) -> list[str]:
    """Sentence-builder words: `build` is the sentence split into tiles ("我 买了 一杯 咖啡"); `also` lists other
    correct orders. Checks the tiles spell the sentence and every `also` uses the same tiles; for Mandarin, gives
    each tile its own pinyin, cut from the sentence's pinyin."""
    import re
    from collections import Counter

    errs = []
    for u in cur["units"]:
        for it in u["items"]:
            if "build" not in it:
                continue
            tiles = it["build"].split()
            if code == "zh":
                han = re.findall(r"[\u4e00-\u9fff]", it["text"])
                if "".join(tiles) != "".join(han):
                    errs.append(f"{u['id']}: tiles '{it['build']}' don't spell {it['text']}")
                    continue
                from teacher.pinyin_check import _syllables

                syl, i, out = _syllables(it["pinyin"]), 0, []
                for t in tiles:
                    out.append({"text": t, "pinyin": "".join(syl[i:i + len(t)])})
                    i += len(t)
                it["tiles"] = out
            else:
                plain = re.sub(r"[.,!?]", "", it["text"]).lower().split()
                if [t.lower() for t in tiles] != plain:
                    errs.append(f"{u['id']}: tiles '{it['build']}' don't spell {it['text']}")
                    continue
                it["tiles"] = [{"text": t} for t in tiles]
            for alt in it.get("also", []):
                if Counter(alt.split()) != Counter(tiles):
                    errs.append(f"{u['id']}: '{alt}' doesn't use the same tiles as '{it['build']}'")
    return errs


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ui", default="Website Analysis", help="UI folder, relative to Project_Teacher")
    ap.add_argument("--lang", nargs="+", default=["en", "zh"])
    ap.add_argument("--existing-only", action="store_true",
                    help="record nothing: use recordings that already exist, leave new lines without audio for now "
                         "(the app records those on the spot), and delete no old files. For when the GPU is busy.")
    a = ap.parse_args()
    public = (ROOT / a.ui / "public").resolve()
    for code in a.lang:
        cur = json.loads((ROOT / "curriculum" / f"{code}.json").read_text(encoding="utf-8"))
        if code == "zh" and (errs := check_pinyin(cur)):
            sys.exit("pinyin mistakes, nothing written:\n  " + "\n  ".join(errs))
        if (errs := make_tiles(code, cur)):
            sys.exit("sentence-builder mistakes, nothing written:\n  " + "\n  ".join(errs))
        made, used, missing = 0, set(), 0
        for u in all_units(cur):
            drill = bool(u.get("drill"))  # tone and sound drills: the clear-tone voices
            for x in lines_of(u):
                spoken = x.get("say", x["text"])
                if code == "zh" and len(spoken) == 1:  # one syllable is over in 0.3 s: say it twice to hear the tone
                    spoken = f"{spoken}。{spoken}。"
                x["audio"] = {}
                if a.existing_only:
                    from teacher.audio import SPEEDS, audio_key, pick_voice

                    have = {g: {sp: public / "audio" / code / f"{audio_key(spoken, *pick_voice(code, g, spoken, drill), sp)}.m4a"
                                for sp in SPEEDS} for g in GENDERS}
                    if all(f.exists() for g in have.values() for f in g.values()):
                        x["audio"] = {g: {sp: f"/audio/{code}/{f.name}" for sp, f in fs.items()} for g, fs in have.items()}
                    else:
                        del x["audio"]
                        missing += 1
                    continue
                for gender in GENDERS:
                    files = speak_all_speeds(spoken, public / "audio" / code, code, gender, drill)
                    x["audio"][gender] = {speed: f"/audio/{code}/{f.name}" for speed, f in files.items()}
                    used.update(f.name for f in files.values())
                made += 1
                print(f"\r{code}: {made} lines", end="", flush=True)
        print()
        stale = [] if a.existing_only else [f for f in (public / "audio" / code).glob("*.m4a") if f.name not in used]
        for f in stale:  # recordings of lines that were edited or re-voiced
            f.unlink()
        out = public / "lessons" / f"{code}.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(cur, ensure_ascii=False, indent=1), encoding="utf-8")
        n = sum(len(u["items"]) for u in cur["units"])
        if a.existing_only:
            print(f"{code}: {missing} lines still need recording (run without --existing-only)")
        print(f"{code}: {len(cur['units'])} units, {n} items, {made} lines voiced, {len(stale)} old removed "
              f"-> {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

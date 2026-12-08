"""Objective pinyin check: compare written pinyin with what pypinyin gives for the characters.

Allowed, because real speech does it: a neutral (toneless) syllable where the dictionary has a tone (míngzi), and the
tone changes of 一 and 不 (yí gè, bú shì). Spacing, capitals and punctuation are ignored.
"""
from __future__ import annotations

import re
import unicodedata

from pypinyin import Style, load_phrases_dict, pinyin

# phrases pypinyin cuts or reads wrongly (each checked against a dictionary); loaded once, so the app server's
# pinyin for tutor replies gets them too
load_phrases_dict({
    "退还是换": [["tuì"], ["hái"], ["shì"], ["huàn"]],  # it reads 退还 (give back) as one word
    "多长时间": [["duō"], ["cháng"], ["shí"], ["jiān"]],  # how long (time), not zhǎng (grow)
    "多长": [["duō"], ["cháng"]],
    "睡不着": [["shuì"], ["bù"], ["zháo"]],  # can't fall asleep
    "马马虎虎": [["mǎ"], ["mǎ"], ["hū"], ["hū"]],  # so-so: hū in speech and in the dictionary's spoken form
    "没收到": [["méi"], ["shōu"], ["dào"]],  # didn't receive, not 没收 (confiscate)
    "项目的": [["xiàng"], ["mù"], ["de"]],  # not 目的 (purpose)
})

_TONE_MARKS = {"̄": 1, "́": 2, "̌": 3, "̀": 4}
_HAN = re.compile(r"[一-鿿]")
# both readings are standard; the dictionary only lists one (谁: shéi is what most people say, shuí is formal)
_ALSO = {"谁": {("shei", 2), ("shui", 2)}}


def _split(syl: str) -> tuple[str, int]:
    d = unicodedata.normalize("NFD", syl.lower())
    tone = next((_TONE_MARKS[c] for c in d if c in _TONE_MARKS), 5)
    base = "".join(c for c in d if c not in _TONE_MARKS and c.isalpha() or c == "̈")
    return unicodedata.normalize("NFC", base).replace("ü", "v").replace("ü", "v"), tone


def _syllables(written: str) -> list[str]:
    """Split written pinyin into syllables (handles 'nǐhǎo', 'míngzi', "xī'ān")."""
    from pypinyin.contrib.tone_convert import to_normal  # noqa: F401  (import check only)

    words = re.findall(r"[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüê]+", written, flags=re.I)  # re.I: capitals like Ā in Ānnà
    out: list[str] = []
    for w in words:
        out += _cut(w)
    return out


_INITIALS = ["zh", "ch", "sh", "b", "p", "m", "f", "d", "t", "n", "l", "g", "k", "h", "j", "q", "x", "r", "z", "c",
             "s", "y", "w"]


def _cut(word: str) -> list[str]:
    """Greedy split of a run of pinyin letters into syllables; each tone mark ends at most one syllable."""
    from pypinyin.constants import PINYIN_DICT  # noqa: F401

    plain = "".join(_split(ch)[0] if ch.isalpha() else ch for ch in word)
    valid = _valid_syllables()
    res, i = [], 0
    while i < len(plain):
        for j in range(min(len(plain), i + 6), i, -1):
            cand = plain[i:j]
            rest = plain[j:]
            # prefer a cut that leaves a valid start for the rest ("xian" vs "xi'an" is ambiguous; take the longest)
            # inside a word, a syllable never starts with a, e or o (that needs an apostrophe: xī'ān), so
            # kěnéng is kě|néng, not kěn|éng
            if cand in valid and (not rest or (rest[0] not in "aeo" and any(rest.startswith(v[:1]) for v in valid))):
                res.append(word[i:j])
                i = j
                break
        else:
            return [word]
    return res


_VALID: set[str] = set()


def _valid_syllables() -> set[str]:
    if not _VALID:
        from pypinyin.constants import PINYIN_DICT

        for v in PINYIN_DICT.values():
            for p in v.split(","):
                _VALID.add(_split(p)[0])
    return _VALID


def check(hanzi: str, written: str) -> str | None:
    """None when `written` is right pinyin for `hanzi`, else what is wrong."""
    chars = _HAN.findall(hanzi)
    want = [p[0] for p in pinyin("".join(chars), style=Style.TONE, heteronym=False)]
    got = _syllables(written)
    if len(got) != len(chars):
        return f"{len(got)} syllables for {len(chars)} characters"
    for ch, w, g in zip(chars, want, got):
        (wb, wt), (gb, gt) = _split(w), _split(g)
        if (gb, gt) in _ALSO.get(ch, ()):
            continue
        if wb != gb:
            return f"{ch}: '{g}' should be '{w}'"
        if wt != gt and gt != 5 and ch not in "一不":
            # strict: pypinyin reads polyphonic characters from the whole phrase (你好 -> hǎo, 中国 -> zhōng); a rare
            # pypinyin mistake only drops a good lesson, which is the safe direction
            return f"{ch}: tone of '{g}' should match '{w}'"
    if len(got) > 1 and all(_split(g)[1] == 5 for g in got):
        return "no tone marks"
    return None

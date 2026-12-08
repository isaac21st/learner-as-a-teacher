"""Shared pieces: paths, the languages, the student-facing prompts, a language detector and batched MLX generation.

The teacher is Qwen3-8B (4-bit, MLX). Each student is a small model (Llama 3.2 1B Instruct, 4-bit) that gets a LoRA
adapter for one language. All weights and data live outside OneDrive in ~/project_teacher_data.
"""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path

DATA = Path(os.environ.get("TEACHER_DATA", Path.home() / "project_teacher_data"))
TEACHER_MODEL = Path(os.environ.get("TEACHER_MODEL", Path.home() / "project_tailor_data/finetune/models/Qwen3-8B-4bit"))
STUDENT_MODEL = Path(os.environ.get("STUDENT_MODEL", DATA / "models/Llama-3.2-1B-Instruct-4bit"))


@dataclass(frozen=True)
class Lang:
    code: str  # short name used in file names
    belebele: str  # Belebele / FLORES code
    name: str  # in English
    native: str  # the language's own name
    mcq: str  # student prompt for a multiple-choice question: {passage} {question} {options}
    open: str  # student prompt for an open question: {passage} {question}
    letter_hint: str  # how the answer line starts in the teacher's examples


LANGS = {
    "zh": Lang("zh", "zho_Hans", "Mandarin Chinese (simplified)", "中文",
               "阅读下面的短文，然后回答问题。\n\n短文：{passage}\n\n问题：{question}\n{options}\n\n请先只写出正确选项的字母，然后用一句中文解释。",
               "阅读下面的短文，然后用中文回答问题，一到两句话即可。\n\n短文：{passage}\n\n问题：{question}",
               "答案"),
    "en": Lang("en", "eng_Latn", "English", "English",
               "Read the passage below, then answer the question.\n\nPassage: {passage}\n\nQuestion: {question}\n{options}\n\n"
               "First write only the letter of the correct option, then explain in one English sentence.",
               "Read the passage below, then answer the question in English, in one or two sentences.\n\nPassage: {passage}\n\n"
               "Question: {question}",
               "Answer"),
    "es": Lang("es", "spa_Latn", "Spanish", "español",
               "Lee el siguiente texto y luego responde la pregunta.\n\nTexto: {passage}\n\nPregunta: {question}\n{options}\n\n"
               "Primero escribe solo la letra de la opción correcta y luego explícala en una oración en español.",
               "Lee el siguiente texto y luego responde la pregunta en español, en una o dos oraciones.\n\nTexto: {passage}\n\n"
               "Pregunta: {question}",
               "Respuesta"),
    "fr": Lang("fr", "fra_Latn", "French", "français",
               "Lisez le texte ci-dessous, puis répondez à la question.\n\nTexte : {passage}\n\nQuestion : {question}\n"
               "{options}\n\nÉcrivez d'abord uniquement la lettre de la bonne réponse, puis expliquez-la en une phrase en "
               "français.",
               "Lisez le texte ci-dessous, puis répondez à la question en français, en une ou deux phrases.\n\n"
               "Texte : {passage}\n\nQuestion : {question}",
               "Réponse"),
    "hi": Lang("hi", "hin_Deva", "Hindi", "हिन्दी",
               "नीचे दिया गया अनुच्छेद पढ़िए, फिर प्रश्न का उत्तर दीजिए।\n\nअनुच्छेद: {passage}\n\nप्रश्न: {question}\n"
               "{options}\n\nपहले केवल सही विकल्प का अक्षर लिखिए, फिर हिंदी में एक वाक्य में कारण बताइए।",
               "नीचे दिया गया अनुच्छेद पढ़िए, फिर प्रश्न का उत्तर हिंदी में एक या दो वाक्यों में दीजिए।\n\n"
               "अनुच्छेद: {passage}\n\nप्रश्न: {question}",
               "उत्तर"),
    "id": Lang("id", "ind_Latn", "Indonesian", "Bahasa Indonesia",
               "Bacalah teks di bawah ini, lalu jawablah pertanyaannya.\n\nTeks: {passage}\n\nPertanyaan: {question}\n"
               "{options}\n\nTulis dulu hanya huruf pilihan yang benar, lalu jelaskan dalam satu kalimat bahasa "
               "Indonesia.",
               "Bacalah teks di bawah ini, lalu jawablah pertanyaan dalam bahasa Indonesia, dalam satu atau dua "
               "kalimat.\n\nTeks: {passage}\n\nPertanyaan: {question}",
               "Jawaban"),
}
LETTERS = "ABCD"


def options_block(opts: list[str]) -> str:
    return "\n".join(f"{LETTERS[i]}. {o}" for i, o in enumerate(opts))


# ---------------------------------------------------------------------------------------------- language check

_CJK = re.compile(r"[一-鿿]")
_LATIN = re.compile(r"[A-Za-zÀ-ÿ]")
_ES = set("el la los las de del que y en un una por para con no es se su sus al lo como más pero sus esta este "
          "fue son ha han muy también entre sobre cuando donde porque sin hasta".split())
_EN = set("the of and to in is that it for was on are with as be by this have from or an they which not were but "
          "has their had been also when there would who i you me my your we he she do does did am what how "
          "can like love glad need".split())  # short chat replies often have only these
_DEVA = re.compile(r"[\u0900-\u097F]")
_FR = set("le la les de des du un une et est en que qui pas pour dans ce cette il elle je vous nous sur avec au aux "
          "mais ou sont très bien merci oui non c'est j'ai suis".split())
_ID = set("yang dan di ini itu dengan untuk tidak ada dari saya anda ke akan bisa juga sudah atau kami mereka apa "
          "dia terima kasih ya baik sekali belum".split())


def lang_share(text: str, code: str) -> float:
    """How much of `text` is in language `code` (0..1). Chinese by script; English and Spanish by common words."""
    if code == "zh":
        cjk, lat = len(_CJK.findall(text)), len(_LATIN.findall(text))
        return cjk / max(1, cjk + lat / 4)  # four Latin letters weigh about one Chinese character
    if code == "hi":  # Devanagari script against Latin letters, as for Chinese
        deva, lat = len(_DEVA.findall(text)), len(_LATIN.findall(text))
        return deva / max(1, deva + lat)
    if code in ("fr", "id"):  # common words, against the other Latin-script languages
        if _CJK.search(text) or _DEVA.search(text):
            return 0.0
        ws = re.findall(r"[a-zàâçéèêëîïôûùüÿœ']+", text.lower())
        sets = {"fr": _FR, "id": _ID, "en": _EN, "es": _ES}
        # a word several languages share (de, la, en, un...) tells nothing, so it counts for none of them
        counts = {c: sum(w in v and not any(w in o for k, o in sets.items() if k != c) for w in ws) for c, v in sets.items()}
        total = sum(counts.values())
        return 0.5 if total == 0 else counts[code] / total
    words = re.findall(r"[a-záéíóúñü]+", text.lower())
    es, en = sum(w in _ES for w in words), sum(w in _EN for w in words)
    if _CJK.search(text):
        return 0.0
    if es + en == 0:
        return 0.5
    return (es if code == "es" else en) / (es + en)


def in_lang(text: str, code: str, min_share: float = 0.8) -> bool:
    return bool(text.strip()) and lang_share(text, code) >= min_share


# ---------------------------------------------------------------------------------------------- MLX

class Model:
    """A model (+ optional LoRA adapter) for batched generation and multiple-choice scoring."""

    def __init__(self, path: Path, adapter: str | Path | None = None, think: bool = False):
        from mlx_lm import load

        self.model, self.tok = load(str(path), adapter_path=str(adapter) if adapter else None)
        self.think = think
        self.is_qwen = "qwen" in str(path).lower()

    def chat(self, user: str, system: str | None = None) -> str:
        msgs = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": user}]
        kw = {"enable_thinking": self.think} if self.is_qwen else {"date_string": "26 Jul 2024"}
        return self.tok.apply_chat_template(msgs, add_generation_prompt=True, tokenize=False, **kw)

    def generate(self, prompts: list[str], temp: float = 0.7, max_tokens: int = 800, batch: int = 16) -> list[str]:
        from mlx_lm.generate import batch_generate
        from mlx_lm.sample_utils import make_sampler

        ids = [self.tok.encode(p, add_special_tokens=False) for p in prompts]
        out: list[str] = []
        for i in range(0, len(ids), 64):
            r = batch_generate(self.model, self.tok, ids[i:i + 64], max_tokens=max_tokens,
                               sampler=make_sampler(temp=temp, top_p=0.95),
                               completion_batch_size=batch, prefill_batch_size=8)
            out += [re.sub(r"<think>.*?</think>", "", t, flags=re.S).strip() for t in r.texts]
        return out

    def pick_letter(self, prompts: list[str], batch: int = 8) -> list[int]:
        """For each prompt, which of A-D the model finds most likely as the first answer token."""
        import mlx.core as mx

        letter_ids = [self.tok.encode(L, add_special_tokens=False)[0] for L in LETTERS]
        picks: list[int] = []
        for p in prompts:  # one at a time: prompts differ in length and this is prefill only (fast)
            ids = mx.array([self.tok.encode(p, add_special_tokens=False)])
            logits = self.model(ids)[0, -1]
            picks.append(int(mx.argmax(logits[mx.array(letter_ids)]).item()))
        return picks


def parse_json(raw: str):
    m = re.search(r"\{.*\}", raw, re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except ValueError:
        return None


def read_jsonl(p: Path) -> list[dict]:
    return [json.loads(l) for l in p.open(encoding="utf-8") if l.strip()] if p.exists() else []

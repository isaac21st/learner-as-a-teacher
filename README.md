# Learner as a Teacher

*(working name)*

**Learn enough to start talking.** A language app whose tutors are small AI models that run on your own
computer. It's also an experiment: a mid-sized model (the *teacher*) writes and checks the training data for much
smaller models (the *tutors*), one per language.

**Try the lessons:** https://isaac21st.github.io/learner-as-a-teacher/

> I'm building a small AI teacher that trains even smaller AI tutors, so anyone can learn a language from a tutor that
> runs on their own computer. That way I can understand how LLMs work and how people learn languages.

## What's in the app

- **Lessons** in English, Mandarin, French, Hindi and Indonesian, from survival phrases up (English and Mandarin go
  to Level 4), each with audio at full, 0.75x and 0.5x speed and a quiz that unlocks the next lesson.
- **A Shanghai trip track** for Mandarin: the metro, taxis, paying by phone, food, the hotel, plus show-this cards.
- **Practice**: spaced review of everything you've learned. **Goals**: minutes per day and a target level.
- **Role-play with a tutor**: works when you run the app yourself (below). The public site has no server, so there the
  tutor is switched off.

Progress is saved in your browser only. Nothing is sent anywhere.

## How the tutors are made

1. **Teacher**: Qwen3-8B (4-bit, [MLX](https://github.com/ml-explore/mlx)) writes practice conversations and
   exercises for a language, then checks them: is it in the right language, does the pinyin match the characters,
   does the reply fit the facts of the scene, does the tutor stay in character.
2. **Tutors**: Llama 3.2 1B Instruct (4-bit), with one LoRA adapter per language trained only on that language's
   checked data. Each new version is scored against the live one on held-out tests before it replaces it.
3. **You**: the app talks to the tutor through a small local server.

The tutors' training data is written only by the local teacher model. The lesson content for learners was written
with help from Claude.

## The models

Every language gets its own tutor: the same small base model, with a LoRA adapter trained only on that language.
Each tutor's adapter is in `models/`, with a model card and its scores.

| Language | Tutor | Version |
| --- | --- | --- |
| Mandarin Chinese (simplified) | `models/Llama-3.2-1B-Tutor-Mandarin` | `basics_zh_r2` |
| English | `models/Llama-3.2-1B-Tutor-English` | `basics_en_r4` |

- Base model (shared by every tutor): [mlx-community/Llama-3.2-1B-Instruct-4bit](https://huggingface.co/mlx-community/Llama-3.2-1B-Instruct-4bit)
- Teacher (used as it is, not changed): [mlx-community/Qwen3-8B-4bit](https://huggingface.co/mlx-community/Qwen3-8B-4bit)
- French, Hindi and Indonesian have lessons but no tutor yet.

**On any computer (Windows, Linux, Mac):** each tutor is also on the
[Releases page](https://github.com/isaac21st/learner-as-a-teacher/releases/tag/tutors-v1) as one 1.3 GB file that
Ollama, LM Studio or llama.cpp can run, even without a graphics card. Each tutor's folder has a `Modelfile`:

```bash
ollama create llama-3.2-1b-tutor-mandarin -f models/Llama-3.2-1B-Tutor-Mandarin/Modelfile
ollama run llama-3.2-1b-tutor-mandarin
```

(Download the `.gguf` into that folder first.) The app's role-play still needs the Mac server below; on other
computers the tutor is a chat partner on its own.

**Built with Llama.** The tutors are derived from Llama 3.2 and are under the Llama 3.2 Community License
(`models/LICENSE`, `models/NOTICE`).

## Run it yourself

Needs an Apple Silicon Mac (MLX) and Python 3.12.

```bash
pip install mlx-lm pypinyin
python scripts/serve.py --ui docs     # then open http://127.0.0.1:8095
```

The server looks for the student model and adapters in `~/project_teacher_data` (see `teacher/common.py`). Without
them the lessons still work; only the tutor needs the model.

## Layout

| Path | What |
| --- | --- |
| `docs/` | The web app (plain HTML, CSS and JavaScript) and its recordings |
| `curriculum/` | Lessons per language, the source for `docs/lessons/` |
| `scripts/content/` | Scripts that write lessons (Level 1 for new languages, the Shanghai track) |
| `scripts/teach*.py` | The teacher: writes and checks training data |
| `scripts/eval_basics.py`, `evalsets/` | Hand-checked tests the tutors are scored on |
| `scripts/make_audio.py`, `teacher/audio.py` | Recordings at three speeds |
| `scripts/serve.py` | The local app server (lessons, speech, tutor chat) |

Voices: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0). Lines recorded with the Mac's own
voices are not published; the browser's voice reads them instead.

Flags: [Twemoji](https://github.com/twitter/twemoji) graphics (CC-BY 4.0) in the
[country-flag-emoji-polyfill](https://github.com/talkjs/country-flag-emoji-polyfill) font (MIT), so they show on Windows
(`docs/fonts/LICENSE.txt`).

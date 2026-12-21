# Llama-3.2-1B-Tutor-Mandarin

A small Mandarin Chinese (simplified) tutor for the Learner as a Teacher app: a LoRA adapter (rank 8,
908 steps) on [mlx-community/Llama-3.2-1B-Instruct-4bit](https://huggingface.co/mlx-community/Llama-3.2-1B-Instruct-4bit), trained only on Mandarin Chinese (simplified) practice
data that the teacher model ([mlx-community/Qwen3-8B-4bit](https://huggingface.co/mlx-community/Qwen3-8B-4bit)) wrote and checked.
Version: `basics_zh_r4`.

## Scores

Hand-checked tests the tutor never saw in training (`evalsets/`, `scripts/eval_basics.py`).

| Test | Base 1B model | This tutor |
| --- | --- | --- |
| Picks the right reply (multiple choice) | 54% | 88% |
| Answers in the right language | 44% | 100% |
| Pinyin matches the characters | 0% | 65% |
| Stays in character | n/a | 100% |

Role-play: 386 replies, in role-plays held out from training and in the app's own lesson scenes (`scripts/teach_roleplay.py eval`). The teacher model checks each reply against the scene's facts.

| Role-play check | Previous tutor (`basics_zh_r2`) | This tutor |
| --- | --- | --- |
| Good replies (every check passes) | 42% | 68% |
| Keeps to the scene's facts | 60% | 86% |
| Answers in the right language | 99% | 99% |
| Stays in character | 100% | 100% |
| Doesn't repeat itself | 69% | 83% |

## Use it

```bash
pip install mlx-lm
mlx_lm.generate --model mlx-community/Llama-3.2-1B-Instruct-4bit --adapter-path models/Llama-3.2-1B-Tutor-Mandarin --prompt "Hello!"
```

Built with Llama. Llama 3.2 is licensed under the Llama 3.2 Community License (`models/LICENSE`).

## Run it on any computer (Windows, Linux, Mac)

Download [`Llama-3.2-1B-Tutor-Mandarin-Q8_0.gguf`](https://github.com/isaac21st/learner-as-a-teacher/releases/tag/tutors-v2) (1.3 GB: this
tutor merged into its base model, 8-bit), put it in this folder, then with [Ollama](https://ollama.com):

```bash
ollama create llama-3.2-1b-tutor-mandarin -f Modelfile
ollama run llama-3.2-1b-tutor-mandarin
```

LM Studio and llama.cpp open the same file directly. No graphics card needed.

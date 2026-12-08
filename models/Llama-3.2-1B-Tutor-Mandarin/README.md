# Llama-3.2-1B-Tutor-Mandarin

A small Mandarin Chinese (simplified) tutor for the Learner as a Teacher app: a LoRA adapter (rank 8,
440 steps) on [mlx-community/Llama-3.2-1B-Instruct-4bit](https://huggingface.co/mlx-community/Llama-3.2-1B-Instruct-4bit), trained only on Mandarin Chinese (simplified) practice
data that the teacher model ([mlx-community/Qwen3-8B-4bit](https://huggingface.co/mlx-community/Qwen3-8B-4bit)) wrote and checked.
Version: `basics_zh_r2`.

## Scores

Hand-checked tests the tutor never saw in training (`evalsets/`, `scripts/eval_basics.py`).

| Test | Base 1B model | This tutor |
| --- | --- | --- |
| Picks the right reply (multiple choice) | 54% | 86% |
| Answers in the right language | 44% | 100% |
| Pinyin matches the characters | 0% | 70% |
| Stays in character | n/a | 96% |

## Use it

```bash
pip install mlx-lm
mlx_lm.generate --model mlx-community/Llama-3.2-1B-Instruct-4bit --adapter-path models/Llama-3.2-1B-Tutor-Mandarin --prompt "Hello!"
```

Built with Llama. Llama 3.2 is licensed under the Llama 3.2 Community License (`models/LICENSE`).

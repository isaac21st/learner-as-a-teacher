# Llama-3.2-1B-Tutor-English

A small English tutor for the Learner as a Teacher app: a LoRA adapter (rank 8,
464 steps) on [mlx-community/Llama-3.2-1B-Instruct-4bit](https://huggingface.co/mlx-community/Llama-3.2-1B-Instruct-4bit), trained only on English practice
data that the teacher model ([mlx-community/Qwen3-8B-4bit](https://huggingface.co/mlx-community/Qwen3-8B-4bit)) wrote and checked.
Version: `basics_en_r4`.

## Scores

Hand-checked tests the tutor never saw in training (`evalsets/`, `scripts/eval_basics.py`).

| Test | Base 1B model | This tutor |
| --- | --- | --- |
| Picks the right reply (multiple choice) | 57% | 89% |
| Answers in the right language | 100% | 100% |
| Stays in character | n/a | 100% |

## Use it

```bash
pip install mlx-lm
mlx_lm.generate --model mlx-community/Llama-3.2-1B-Instruct-4bit --adapter-path models/Llama-3.2-1B-Tutor-English --prompt "Hello!"
```

Built with Llama. Llama 3.2 is licensed under the Llama 3.2 Community License (`models/LICENSE`).

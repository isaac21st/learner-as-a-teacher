"""Kokoro speech worker. Runs in its own environment (~/project_teacher_data/tts_venv: PyTorch + kokoro), apart
from the MLX one, and keeps the voice models loaded between requests.

Reads one JSON request per line on stdin: {"text", "voice", "lang": "en"|"zh"|"hi", "speed": 1.0, "out": "/path.wav"}
and answers one JSON line: {"ok": true} or {"ok": false, "error": "..."}.
Kokoro (hexgrad/Kokoro-82M, Apache-2.0). English and Hindi use the v1.0 model, Mandarin the v1.1-zh model.
"""
import json
import os
import sys

os.environ.setdefault("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")  # never send a stored Hugging Face token
import warnings

warnings.filterwarnings("ignore")
import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
from kokoro import KPipeline  # noqa: E402

REPOS = {"en": ("a", "hexgrad/Kokoro-82M"), "zh": ("z", "hexgrad/Kokoro-82M-v1.1-zh"), "hi": ("h", "hexgrad/Kokoro-82M")}
_pipes = {}


def pipe(lang):
    if lang not in _pipes:
        code, repo = REPOS[lang]
        _pipes[lang] = KPipeline(lang_code=code, repo_id=repo)
    return _pipes[lang]


real_stdout = sys.stdout
sys.stdout = sys.stderr  # library chatter must not mix with the replies
for line in sys.stdin:
    try:
        r = json.loads(line)
        audio = np.concatenate([x.audio.numpy() for x in pipe(r["lang"])(r["text"], voice=r["voice"], speed=r.get("speed", 1.0))])
        sf.write(r["out"], audio, 24000)
        reply = {"ok": True}
    except Exception as e:  # noqa: BLE001
        reply = {"ok": False, "error": f"{type(e).__name__}: {e}"}
    real_stdout.write(json.dumps(reply) + "\n")
    real_stdout.flush()

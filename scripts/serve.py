"""Local web server for Project Teacher: a small JSON API over the trained students, plus the web app's files.

  python scripts/serve.py [--port 8095] [--host 127.0.0.1] [--ui "Website Analysis"]
  then open http://127.0.0.1:8095

It serves the web app ("Website Analysis" and its public/ folder) when that folder exists, else ui/.
Any page can call the API (see ui/API.md). Each language loads its student the first time it is used:
the newest adapters/basics_<lang>_r* folder that has a finished adapters.safetensors, else the plain base model.
Only one reply is generated at a time (the Mac has one GPU), so requests queue.
"""
from __future__ import annotations

import argparse
import json
import mimetypes
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from teacher.common import DATA, LANGS, STUDENT_MODEL, lang_share  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
UI_DIRS: list[Path] = []  # folders searched in order for web files; set in main()
SPEECH_CACHE = DATA / "audio_cache"
mimetypes.add_type("audio/mp4", ".m4a")
SERVED = ("zh", "en")  # languages with a trained student so far
HISTORY_TURNS = 3  # students were trained on single questions; keep only a short tail of the chat
_HAN = re.compile(r"[一-鿿]")

_models: dict[str, object] = {}
_gpu = threading.Lock()


def adapter_for(code: str) -> Path | None:
    done = [(int(m.group(1)), p) for p in (DATA / "adapters").glob(f"basics_{code}_r*")
            if (m := re.fullmatch(rf"basics_{code}_r(\d+)", p.name)) and (p / "adapters.safetensors").exists()]
    return max(done)[1] if done else None


def model_for(code: str):
    if code not in _models:
        from mlx_lm import load

        ad = adapter_for(code)
        model, tok = load(str(STUDENT_MODEL), adapter_path=str(ad) if ad else None)
        _models[code] = (model, tok, ad)
    return _models[code]


def to_pinyin(text: str) -> str:
    from pypinyin import Style, pinyin

    import teacher.pinyin_check  # noqa: F401  (loads its fixes for phrases pypinyin gets wrong)

    if not _HAN.search(text):
        return ""
    joined = " ".join(p[0] for p in pinyin(text, style=Style.TONE))
    joined = re.sub(r"\s+([！？。，、；：,.!?;:])", r"\1", joined).replace("！", "! ").replace("？", "? ").replace(
        "。", ". ").replace("，", ", ")
    return re.sub(r" {2,}", " ", joined).strip()


def speech(text: str, code: str, speed: str, gender: str = "woman") -> Path:
    """Spoken audio (.m4a) for any text, in the chosen voice and speed, cached."""
    from teacher.audio import GENDERS, SPEEDS, VOICES, speak_all_speeds

    text = text.strip()[:400]
    if not text:
        raise ValueError("text is empty")
    speed = "0.5" if speed == "slow" else speed
    if code not in VOICES or speed not in SPEEDS or gender not in GENDERS:
        raise ValueError(f"lang must be one of {list(VOICES)}, speed one of {list(SPEEDS)}, voice one of {list(GENDERS)}")
    return speak_all_speeds(text, SPEECH_CACHE, code, gender, speeds=(speed,))[speed]


def chat(code: str, messages: list[dict], max_tokens: int = 200, temperature: float = 0.3, system: str = "") -> dict:
    """The student's next reply. `system` (optional) sets a role-play: who the tutor plays and the facts to keep to
    (prices, times), kept in front of the short chat tail on every turn."""
    from mlx_lm import generate
    from mlx_lm.sample_utils import make_sampler

    msgs = [{"role": m["role"], "content": str(m["content"])} for m in messages
            if m.get("role") in ("user", "assistant") and str(m.get("content", "")).strip()]
    if not msgs or msgs[-1]["role"] != "user":
        raise ValueError("messages must end with a user message")
    msgs = msgs[-(HISTORY_TURNS * 2 - 1):]
    if str(system).strip():
        msgs = [{"role": "system", "content": str(system).strip()[:1200]}] + msgs
    with _gpu:
        model, tok, ad = model_for(code)
        prompt = tok.apply_chat_template(msgs, add_generation_prompt=True, tokenize=False, date_string="26 Jul 2024")
        t0 = time.time()
        reply = generate(model, tok, prompt, max_tokens=max(1, min(int(max_tokens), 600)),
                         sampler=make_sampler(temp=max(0.0, float(temperature)), top_p=0.95)).strip()
    out = {"lang": code, "reply": reply, "model": ad.name if ad else "base", "seconds": round(time.time() - t0, 2),
           "in_language": round(lang_share(reply, code), 2)}
    if code == "zh":
        out["pinyin"] = to_pinyin(reply)  # dictionary pinyin, not the model's
    return out


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: bytes, ctype: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")  # lets a page opened from a file or another port call it
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        # recordings are named by their content, so they can be kept; the app's own files must be re-checked every
        # time, or a browser keeps running an old copy after the lessons are rebuilt
        audio = ctype.startswith("audio/") and self.path.startswith("/audio/")
        self.send_header("Cache-Control", "public, max-age=31536000, immutable" if audio else "no-cache")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, status: int, obj) -> None:
        self._send(status, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8")

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._send(204, b"", "text/plain")

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?")[0]
        if path == "/api/health":
            return self._json(200, {"ok": True, "loaded": sorted(_models)})
        if path == "/api/languages":
            return self._json(200, [{"code": c, "name": LANGS[c].name, "native": LANGS[c].native,
                                     "model": (adapter_for(c).name if adapter_for(c) else "base")} for c in SERVED])
        if path == "/api/speak":  # GET so it can be an <audio src>: /api/speak?lang=zh&speed=0.75&voice=man&text=你好
            from urllib.parse import parse_qs, urlsplit

            q = {k: v[0] for k, v in parse_qs(urlsplit(self.path).query).items()}
            try:
                f = speech(q.get("text", ""), q.get("lang", "en"), q.get("speed", "normal"), q.get("voice", "woman"))
            except ValueError as e:
                return self._json(400, {"error": str(e)})
            except (RuntimeError, OSError) as e:
                return self._json(500, {"error": f"speech failed: {e}"})
            return self._send(200, f.read_bytes(), "audio/mp4")
        from urllib.parse import unquote

        rel = unquote(path).lstrip("/") or "index.html"
        for root in UI_DIRS:
            f = (root / rel).resolve()
            if root.resolve() in f.parents and f.is_file():
                return self._send(200, f.read_bytes(), mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        self._json(404, {"error": "not found"})

    def do_HEAD(self) -> None:  # noqa: N802
        self.do_GET()

    def do_POST(self) -> None:  # noqa: N802
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        except ValueError:
            return self._json(400, {"error": "body must be JSON"})
        path = self.path.split("?")[0]
        try:
            if path == "/api/chat":
                code = body.get("lang")
                if code not in SERVED:
                    return self._json(400, {"error": f"lang must be one of {list(SERVED)}"})
                return self._json(200, chat(code, body.get("messages") or [], body.get("max_tokens", 200),
                                            body.get("temperature", 0.3), body.get("system", "")))
            if path == "/api/pinyin":
                return self._json(200, {"text": body.get("text", ""), "pinyin": to_pinyin(str(body.get("text", "")))})
            if path == "/api/check_pinyin":
                from teacher.pinyin_check import check

                problem = check(str(body.get("hanzi", "")), str(body.get("pinyin", "")))
                return self._json(200, {"ok": problem is None, "problem": problem,
                                        "expected": to_pinyin(str(body.get("hanzi", "")))})
        except ValueError as e:
            return self._json(400, {"error": str(e)})
        self._json(404, {"error": "not found"})

    def log_message(self, fmt, *args) -> None:
        sys.stderr.write("%s %s\n" % (time.strftime("%H:%M:%S"), fmt % args))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8095)
    ap.add_argument("--ui", default="Website Analysis", help="web app folder, relative to Project_Teacher")
    a = ap.parse_args()
    app = ROOT / a.ui
    UI_DIRS[:] = [app, app / "public"] if (app / "index.html").exists() else [ROOT / "ui"]
    print(f"Project Teacher on http://{a.host}:{a.port}  serving {UI_DIRS[0].name}  (students: " +
          ", ".join(f"{c}={adapter_for(c).name if adapter_for(c) else 'base'}" for c in SERVED) + ")", flush=True)
    ThreadingHTTPServer((a.host, a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()

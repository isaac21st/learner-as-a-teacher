"""Speech audio for lessons and the tutor, saved as small AAC .m4a files every browser can play.

Two engines, both offline on this Mac:
  kokoro  natural neural voices (Kokoro-82M, Apache-2.0) for words, phrases and sentences. Runs in its own environment
          (~/project_teacher_data/tts_venv) through teacher/kokoro_worker.py.
  say     the Mac's Eloquence voices (Flo, Eddy) for Mandarin tone drills and single syllables: robotic, but their tones
          measure textbook-clean, where Kokoro blurs tones on a word said on its own.
Every line is made at three speeds: full, 0.75x and 0.5x. A slower speaking rate alone does not reach those lengths,
so each slow version is spoken at a gentler rate for natural pacing, then time-stretched (pitch unchanged, by
tools/stretch.swift) to exactly 1/speed of the full-speed length.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import tempfile
import threading
from pathlib import Path

DATA = Path.home() / "project_teacher_data"
TTS_PYTHON = DATA / "tts_venv" / "bin" / "python"
WORKER = Path(__file__).with_name("kokoro_worker.py")
STRETCH = DATA / "bin" / "stretch"  # built from tools/stretch.swift

# (engine, voice). Picked by ear by the user from samples (2026-11-29).
VOICES = {
    "en": {"woman": ("kokoro", "af_heart"), "man": ("kokoro", "am_michael")},
    "zh": {"woman": ("kokoro", "zf_001"), "man": ("kokoro", "zm_009")},
    "hi": {"woman": ("kokoro", "hf_alpha"), "man": ("kokoro", "hm_omega")},  # added 2026-12-18 for a man's voice
    # the Mac's own voices: Indonesian has only a woman's voice on the Mac
    "fr": {"woman": ("say", "Amélie"), "man": ("say", "Thomas")},
    "id": {"woman": ("say", "Damayanti"), "man": ("say", "Damayanti")},
}
DRILL_VOICES = {"woman": ("say", "Flo (Chinese (China mainland))"), "man": ("say", "Eddy (Chinese (China mainland))")}
GENDERS = ("woman", "man")
SPEEDS = {"normal": 1.0, "0.75": 0.75, "0.5": 0.5}
SAY_RATE = {"Flo (Chinese (China mainland))": 85, "Eddy (Chinese (China mainland))": 85}  # words per minute
NATURAL = {"0.75": 0.85, "0.5": 0.7}  # share of full speed the voice is asked for before stretching


def pick_voice(code: str, gender: str, text: str, drill: bool = False) -> tuple[str, str]:
    """Mandarin drills and single syllables get the clear-tone voices; everything else the natural ones."""
    if code == "zh" and (drill or len(re.sub(r"[。！？，\s]", "", text)) <= 1):
        return DRILL_VOICES[gender]
    return VOICES[code][gender]


def audio_key(text: str, engine: str, voice: str, speed: str) -> str:
    return hashlib.sha1(f"v3|{engine}|{voice}|{speed}|{text}".encode()).hexdigest()[:16]


def duration(path: Path) -> float:
    out = subprocess.run(["afinfo", str(path)], check=True, capture_output=True, text=True).stdout
    return float(re.search(r"estimated duration: ([\d.]+)", out).group(1))


class _Kokoro:
    """One long-lived worker process; requests are serialised."""

    def __init__(self) -> None:
        self.proc = None
        self.lock = threading.Lock()

    def speak(self, text: str, voice: str, lang: str, speed: float, out: Path) -> None:
        with self.lock:
            if self.proc is None or self.proc.poll() is not None:
                self.proc = subprocess.Popen([str(TTS_PYTHON), "-I", str(WORKER)], stdin=subprocess.PIPE,
                                             stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                                             env={"HF_HUB_DISABLE_IMPLICIT_TOKEN": "1", "HF_HUB_OFFLINE": "1",
                                                  "PATH": "/usr/bin:/bin", "HOME": str(Path.home())})
            self.proc.stdin.write(json.dumps({"text": text, "voice": voice, "lang": lang, "speed": speed,
                                              "out": str(out)}) + "\n")
            self.proc.stdin.flush()
            reply = json.loads(self.proc.stdout.readline() or '{"ok": false, "error": "worker stopped"}')
        if not reply["ok"]:
            raise RuntimeError(reply["error"])


KOKORO = _Kokoro()


def _render(text: str, engine: str, voice: str, lang: str, share: float, out: Path) -> None:
    """Raw speech at `share` of full speed, as .wav/.aiff."""
    if engine == "kokoro":
        KOKORO.speak(text, voice, lang, share, out)
    else:
        subprocess.run(["say", "-v", voice, "-r", str(max(50, round(SAY_RATE.get(voice, 165) * share))), "-o", str(out),
                        "--", text], check=True)


def speak_to_file(text: str, out: Path, engine: str, voice: str, lang: str, speed: str = "normal",
                  full: Path | None = None) -> Path:
    """Write `text` to `out` (.m4a) at `speed`. For slow speeds, `full` is the full-speed .m4a to match lengths to.
    Skips the work if the file already exists."""
    if out.exists() and out.stat().st_size > 0:
        return out
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / ("a.wav" if engine == "kokoro" else "a.aiff")
        _render(text, engine, voice, lang, NATURAL.get(speed, 1.0), raw)
        if SPEEDS[speed] < 1:
            if full is None or not full.exists():
                full = Path(tmp) / ("f.wav" if engine == "kokoro" else "f.aiff")
                _render(text, engine, voice, lang, 1.0, full)
            factor = duration(full) / SPEEDS[speed] / duration(raw)
            if factor > 1.01:
                stretched = Path(tmp) / "s.wav"
                subprocess.run([str(STRETCH), str(raw), str(stretched), f"{factor:.4f}"], check=True)
                raw = stretched
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "64000", str(raw), str(out)], check=True,
                       capture_output=True)
    return out


def speak_all_speeds(text: str, folder: Path, code: str, gender: str, drill: bool = False,
                     speeds: tuple[str, ...] = tuple(SPEEDS)) -> dict[str, Path]:
    """One line in one voice at the given speeds (full speed is always made: slow ones are timed against it)."""
    engine, voice = pick_voice(code, gender, text, drill)
    files = {}
    for speed in ["normal"] + [x for x in speeds if x != "normal"]:
        f = folder / f"{audio_key(text, engine, voice, speed)}.m4a"
        files[speed] = speak_to_file(text, f, engine, voice, code, speed, files.get("normal"))
    return files

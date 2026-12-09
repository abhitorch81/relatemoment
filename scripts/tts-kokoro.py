"""Neural text-to-speech for the demo voiceover (Kokoro-82M, runs locally, no API key).

usage: python tts-kokoro.py OUT_DIR VOICE SPEED < lines.json     (lines.json = ["sentence", ...])
writes OUT_DIR/n0.wav, n1.wav, ...  Needs: pip install kokoro-onnx soundfile
Model files (kokoro-v1.0.int8.onnx, voices-v1.0.bin) are looked up in $KOKORO_DIR.
Get them from https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
"""
import json, os, sys
import soundfile as sf
from kokoro_onnx import Kokoro

out, voice, speed = sys.argv[1], sys.argv[2], float(sys.argv[3])
d = os.environ["KOKORO_DIR"]
k = Kokoro(os.path.join(d, "kokoro-v1.0.int8.onnx"), os.path.join(d, "voices-v1.0.bin"))
os.makedirs(out, exist_ok=True)
for i, text in enumerate(json.load(sys.stdin)):
    samples, sr = k.create(text, voice=voice, speed=speed, lang="en-gb" if voice.startswith("b") else "en-us")
    sf.write(os.path.join(out, f"n{i}.wav"), samples, sr)
    print(f"n{i}.wav {len(samples)/sr:.1f}s", flush=True)

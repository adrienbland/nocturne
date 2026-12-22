"""Reads text on stdin, writes a spoken MP3 (Piper voice, LAME). Usage: voice.py model.onnx out.mp3"""
import sys

import lameenc
from piper import PiperVoice

voice = PiperVoice.load(sys.argv[1])
rate = voice.config.sample_rate
enc = lameenc.Encoder()
enc.set_bit_rate(64)
enc.set_in_sample_rate(rate)
enc.set_channels(1)
enc.set_quality(5)
silence = lambda s: b"\0\0" * int(rate * s)
with open(sys.argv[2], "wb") as out:
    for line in sys.stdin.read().splitlines():
        if not line.strip():
            out.write(enc.encode(silence(0.5)))
            continue
        for chunk in voice.synthesize(line):
            out.write(enc.encode(chunk.audio_int16_bytes + silence(0.25)))
    out.write(enc.flush())

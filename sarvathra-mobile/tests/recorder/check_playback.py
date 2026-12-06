"""Synthetic cross-decoder regression checks; no personal audio is used."""
from array import array
from pathlib import Path
import math
import struct
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[2]


def run(*args):
    return subprocess.run(args, check=True, capture_output=True).stdout


def pages(data):
    offset = 0
    while offset < len(data):
        start = offset + 27 + data[offset + 26]
        end = start + sum(data[offset + 27:start])
        yield bytearray(data[offset:end])
        offset = end


def crc_page(page):
    page[22:26] = bytes(4)
    crc = 0
    for byte in page:
        crc ^= byte << 24
        for _ in range(8):
            crc = ((crc << 1) ^ (0x04C11DB7 if crc & 0x80000000 else 0)) & 0xFFFFFFFF
    struct.pack_into('<I', page, 22, crc)
    return page


def metadata(serial, sequence, flags, payload):
    lacing = bytes([255]) * (len(payload) // 255) + bytes([len(payload) % 255])
    return crc_page(bytearray(struct.pack('<4sBBQIIIB', b'OggS', 0, flags, 0,
                                         serial, sequence, 0, len(lacing)) + lacing + payload))


def samples(path):
    data = run('ffmpeg', '-v', 'error', '-i', str(path), '-map', '0:a:0', '-ar', '48000', '-f', 'f32le', '-')
    result = array('f'); result.frombytes(data)
    return result


with tempfile.TemporaryDirectory(prefix='sarvathra-playback-') as temporary:
    work = Path(temporary)
    converter = work / 'convert'
    core = root / 'modules/sarvathra-recorder/ios'
    run('xcrun', 'swiftc', '-O', '-module-cache-path', str(work / 'modules'),
        *(str(core / 'Core' / name) for name in ['RecorderCredentials.swift', 'RecorderTransfer.swift', 'RecorderAudio.swift']),
        str(core / 'RecorderPlayback.swift'), str(root / 'tests/recorder/RecorderPlaybackCheck.swift'), '-o', str(converter))
    fixtures = []
    for name, channels, frame_ms, bitrate in [('mono', 1, '20', '32k'), ('stereo', 2, '60', '96k'), ('short', 1, '2.5', '32k'), ('speech', 1, '20', '12k')]:
        ogg = work / (name + '.ogg')
        signal = 'aevalsrc=0.1*sin(2*PI*440*t)' + ('|0.1*sin(2*PI*660*t)' if channels == 2 else '') + ':s=48000:d=2.37'
        run('ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', signal, '-c:a', 'libopus', '-frame_duration', frame_ms, '-b:a', bitrate, str(ogg))
        fixtures.append((ogg, channels, 0))
    # Reproduce the Note Pro's vendor stream, nonzero granule origin, and zero pre-skip.
    source = list(pages(fixtures[0][0].read_bytes()))
    sid = struct.unpack_from('<I', source[0], 14)[0] ^ 0xFFFFFFFF
    for i, page in enumerate(source):
        if i == 0:
            body = 27 + page[26]
            page[body + 10:body + 12] = bytes(2)
        elif i >= 2:
            struct.pack_into('<Q', page, 6, struct.unpack_from('<Q', page, 6)[0] + 960)
        crc_page(page)
    vendor = work / 'vendor.ogg'
    vendor.write_bytes(source[0] + metadata(sid, 0, 2, bytes(300)) + b''.join(source[1:]) + metadata(sid, 1, 4, bytes(23)))
    fixtures.append((vendor, 1, 120))
    for ogg, channels, native_priming in fixtures:
        wav = ogg.with_suffix('.wav')
        run(str(converter), str(ogg), str(wav))
        expected, actual = samples(ogg), samples(wav)
        expected = expected[native_priming * channels:]
        assert len(actual) == len(expected), (ogg.name, len(actual), len(expected))
        rmse = math.sqrt(sum((x-y)**2 for x, y in zip(actual, expected)) / len(actual))
        # Independent Opus decoders can differ in low-bitrate SILK filtering.
        # Check strong waveform agreement as well as exact output length.
        energy_a = sum(x*x for x in actual)
        energy_b = sum(x*x for x in expected)
        correlation = sum(x*y for x, y in zip(actual, expected)) / math.sqrt(energy_a * energy_b)
        assert correlation > 0.98, (ogg.name, correlation)
        assert 0.9 < energy_a / energy_b < 1.1, (ogg.name, energy_a / energy_b)
        assert max(map(abs, actual)) > 0.02, ogg.name
        print(f'{ogg.stem}: duration, audible signal and FFmpeg correlation {correlation:.6f} (RMSE {rmse:.8f})')
    broken = work / 'broken.ogg'
    broken.write_bytes(vendor.read_bytes()[:-3])
    rejected = work / 'rejected.wav'
    failure = subprocess.run([str(converter), str(broken), str(rejected)], capture_output=True)
    assert failure.returncode != 0 and not rejected.exists()
    print('Truncated input rejected without publishing a playback file.')

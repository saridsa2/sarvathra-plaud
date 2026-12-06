"""Disposable reference fixtures using OpenSSL and FFmpeg, never personal audio."""
from pathlib import Path
import struct
import subprocess
import sys

folder = Path(sys.argv[1])
key = bytes(range(32))
nonce = bytes(range(12))
counter = 7
iv = struct.pack("<I", counter) + nonce


def encrypt(data):
    return subprocess.run(["openssl", "enc", "-chacha20", "-K", key.hex(), "-iv", iv.hex()],
                          input=data, capture_output=True, check=True).stdout


raw = bytes(range(256)) * 3 + bytes(range(51))
(folder / "reference.raw").write_bytes(raw)
(folder / "reference.chacha").write_bytes(encrypt(raw))
subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
                "-c:a", "libopus", "-ac", "1", str(folder / "reference.ogg")], check=True)
public = subprocess.run(["openssl", "pkey", "-in", str(folder / "rsa.pem"), "-pubout"], capture_output=True, check=True).stdout
(folder / "public.pem").write_bytes(public)
wrapped = subprocess.run(["openssl", "pkeyutl", "-encrypt", "-pubin", "-inkey", str(folder / "public.pem"),
                          "-pkeyopt", "rsa_padding_mode:pkcs1"], input=key, capture_output=True, check=True).stdout
header = bytearray(512)
header[:8] = b"PLAUD.AI"
struct.pack_into("<HH", header, 8, 1, 512)
struct.pack_into("<I", header, 128, counter)
header[132:144] = nonce
header[256:512] = wrapped
(folder / "reference.plaud").write_bytes(header + encrypt((folder / "reference.ogg").read_bytes()))

# A separate metadata stream, as observed on Note Pro. Fixtures remain fully
# synthetic; CRC generation is independent of the Swift implementation.
def ogg_page(serial, sequence, flags, payload):
    lacing = bytes([255]) * (len(payload) // 255) + bytes([len(payload) % 255])
    page = bytearray(struct.pack("<4sBBQIIIB", b"OggS", 0, flags, 0, serial, sequence, 0, len(lacing)) + lacing + payload)
    crc = 0
    for byte in page:
        crc ^= byte << 24
        for _ in range(8):
            crc = ((crc << 1) ^ (0x04C11DB7 if crc & 0x80000000 else 0)) & 0xFFFFFFFF
    struct.pack_into("<I", page, 22, crc)
    return page


audio = (folder / "reference.ogg").read_bytes()
segments = audio[26]
first_end = 27 + segments + sum(audio[27:27 + segments])
metadata_serial = struct.unpack_from("<I", audio, 14)[0] ^ 0xFFFFFFFF
metadata_start = ogg_page(metadata_serial, 0, 2, b"Synthetic metadata" + bytes(282))
metadata_end = ogg_page(metadata_serial, 1, 4, bytes(23))
multi = audio[:first_end] + metadata_start + audio[first_end:] + metadata_end
(folder / "multiplexed.ogg").write_bytes(multi)
(folder / "multiplexed.plaud").write_bytes(header + encrypt(multi))
# CRC-valid structural errors must fail too, not only corrupted checksums.
(folder / "metadata-gap.ogg").write_bytes(audio[:first_end] + metadata_start + audio[first_end:] + ogg_page(metadata_serial, 2, 4, bytes(23)))
(folder / "metadata-unfinished.ogg").write_bytes(audio[:first_end] + metadata_start + audio[first_end:])

# NotePin-style mono CBR Opus: fixed 80-byte / 20 ms packets. Extract actual
# libopus packets so the Kotlin Ogg wrapper can be checked by FFmpeg independently.
subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=523:duration=1:sample_rate=16000",
                "-c:a", "libopus", "-ac", "1", "-ar", "16000", "-b:a", "32k", "-vbr", "off",
                "-application", "lowdelay", "-frame_duration", "20", str(folder / "fixed.ogg")], check=True)
fixed = (folder / "fixed.ogg").read_bytes()
packets, partial_packet, pos = [], bytearray(), 0
while pos < len(fixed):
    count = fixed[pos + 26]
    sizes = fixed[pos + 27:pos + 27 + count]
    cursor = pos + 27 + count
    for size in sizes:
        partial_packet.extend(fixed[cursor:cursor + size]); cursor += size
        if size < 255:
            packets.append(bytes(partial_packet)); partial_packet.clear()
    pos = cursor
raw_opus = b"".join(packets[2:])
assert all(len(p) == 80 and p[0] == 0xB8 for p in packets[2:])
(folder / "fixed.rawopus").write_bytes(raw_opus)
segment_stream = subprocess.run(["openssl", "enc", "-chacha20", "-K", key.hex(), "-iv", (bytes(4) + nonce).hex()],
                                input=bytes(80), capture_output=True, check=True).stdout
segmented = bytes(value ^ segment_stream[i % 80] for i, value in enumerate(raw_opus))
segment_header = bytearray(header)
struct.pack_into("<HH", segment_header, 48, 5, 1)
struct.pack_into("<I", segment_header, 144, 80)
(folder / "segmented.plaud").write_bytes(segment_header + segmented)
# Preserve the SDK's hardware bookmark encoding while producing identical audio.
marked = bytearray(segmented); marked[80] ^= 1
(folder / "segmented-marked.plaud").write_bytes(segment_header + marked)
# SDK-recognized firmware anomaly: an unencrypted PKCS#1-shaped key block.
anomaly = bytearray(segment_header)
anomaly[256:512] = bytes([0, 2]) + bytes([0x55]) * 221 + bytes([0]) + key
(folder / "segmented-key-anomaly.plaud").write_bytes(anomaly + segmented)

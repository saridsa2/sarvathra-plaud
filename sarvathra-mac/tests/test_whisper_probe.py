import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest
import wave

spec = importlib.util.spec_from_file_location('probe', Path(__file__).parents[1] / 'scripts/whisper_probe.py')
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)


class CaptureTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.path = Path(cls.temp.name)
        subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'libopus', str(cls.path/'fixture.ogg')], check=True)
        cls.ogg = (cls.path/'fixture.ogg').read_bytes()

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_valid_pages_and_partial_tail(self):
        self.assertEqual(probe.complete_ogg_prefix(self.ogg), self.ogg)
        partial = probe.complete_ogg_prefix(self.ogg[:-10])
        self.assertTrue(self.ogg.startswith(partial))
        self.assertLess(len(partial), len(self.ogg)-10)
        self.assertEqual(probe.complete_ogg_prefix(self.ogg[:20]), b'')

    def test_corrupt_checksum(self):
        corrupt = bytearray(self.ogg)
        corrupt[30] ^= 1
        with self.assertRaisesRegex(ValueError, 'CRC'):
            probe.complete_ogg_prefix(corrupt)

    def test_duplicate_stream_sequence(self):
        with self.assertRaisesRegex(ValueError, 'sequence'):
            probe.complete_ogg_prefix(self.ogg + self.ogg)

    def test_non_ogg(self):
        with self.assertRaisesRegex(ValueError, 'Invalid Ogg'):
            probe.complete_ogg_prefix(bytes(40))

    def test_missing_or_unsupported_wav(self):
        with self.assertRaises(FileNotFoundError):
            probe.read_wav(self.path/'missing.wav')
        with wave.open(str(self.path/'stereo.wav'), 'wb') as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(16000)
            w.writeframes(bytes(64))
        with self.assertRaisesRegex(ValueError, 'mono'):
            probe.read_wav(self.path/'stereo.wav')


if __name__ == '__main__':
    unittest.main()

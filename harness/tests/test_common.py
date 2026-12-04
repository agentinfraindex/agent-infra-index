import os
import pathlib
import sys
import subprocess
import unittest
from unittest.mock import patch
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from common import summarize, failure
from sandboxes.run import managed


class HarnessTests(unittest.TestCase):
    def test_missing_modal_secret_cannot_silently_pass(self):
        env = {**os.environ, "BENCH_ALLOW_PAID": "1", "MODAL_TOKEN_ID": "", "MODAL_TOKEN_SECRET": ""}
        result = subprocess.run([sys.executable, "harness/sandboxes/run.py", "modal"], cwd=pathlib.Path(__file__).resolve().parents[2], env=env, text=True, capture_output=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn("Missing credentials for selected providers: modal", result.stderr)

    def test_failed_samples_never_enter_timings(self):
        result = summarize([{"ok": True, "total_ms": 2}, {"ok": True, "total_ms": 4}, {"ok": False, "total_ms": 999, "error_kind": "quota"}], ["total_ms"])
        self.assertEqual(result["total_ms_p50"], 3)
        self.assertEqual(result["error_counts"], {"quota": 1})

    def test_auth_error_is_safe(self):
        error = Exception("invalid api key secret-value")
        with patch.dict(os.environ, {"E2B_API_KEY": "secret-value"}):
            result = failure(error)
        self.assertEqual(result["error_kind"], "auth")
        self.assertNotIn("secret-value", result["error"])

    def test_cleanup_runs_on_workload_error(self):
        released = []
        with self.assertRaises(ValueError):
            with managed("sandbox", released.append):
                raise ValueError("workload failed")
        self.assertEqual(released, ["sandbox"])

    def test_cleanup_error_preserves_primary_failure(self):
        def release(_):
            raise RuntimeError("release failed")
        try:
            with managed("sandbox", release):
                raise ValueError("original failure")
        except ValueError as error:
            self.assertEqual(str(error), "original failure")
            self.assertEqual(str(error.cleanup_error), "release failed")


if __name__ == '__main__':
    unittest.main()

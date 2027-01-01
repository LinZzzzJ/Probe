from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from server import bench_guard as g


class Guard(TestCase):
    def test_recovery_block_remains_after_owner_loss(self):
        with TemporaryDirectory() as tmp, patch.object(g, "path", return_value=Path(tmp) / "test.lock"):
            handle = g.begin()
            try:
                with self.assertRaises(ValueError):
                    g.begin()
                with self.assertRaises(ValueError):
                    g.status(True)
            finally:
                handle.close()
            self.assertTrue(g.status()["blocked"])
            with self.assertRaises(ValueError):
                g.begin()
            g.status(True)
            g.release(g.begin(), True)
            self.assertFalse(g.status()["blocked"])
            g.release(g.begin(), False)
            with self.assertRaises(ValueError), g.single():
                pass

    def test_bounds_reject_nan_negative_and_missing(self):
        for limits in (None, {}, {"V": float("nan")}, {"V": -1}, {"V": 3}):
            with self.assertRaises(ValueError):
                g.check_output("D", "直流电源", "set_voltage", {"value": -4}, limits)
        with self.assertRaises(ValueError):
            g.check_output(
                "D", "直流电源", "psu.apply_output", {"voltage": 3, "current": 2}, {"V": 4, "A": 1}
            )
        g.check_output("D", "直流电源", "set_voltage", {"value": -4}, {"V": 4})

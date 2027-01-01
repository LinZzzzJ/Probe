import os
import subprocess
import time
from pathlib import Path
from unittest import TestCase, skipUnless
from unittest.mock import patch

from server import bench, instruments


class Authorization(TestCase):
    def test_unreviewed_mode_or_write_disallowed(self):
        with patch.object(bench, "offline", return_value={"rows": [{"sensitive": True}]}):
            p = bench.prepare({"mode": "live", "plan": {}})
        args = {"action": "start", "mode": "live", "ticket": p["ticket"], "confirmed": True}
        for data in [args, {**args, "mode": "demo"}, {**args, "ticket": "other"}, {**args, "confirmed": 1}]:
            with self.assertRaises(ValueError):
                bench.request(data)
        with instruments._BUSY, self.assertRaisesRegex(ValueError, "采集"):
            bench.request({**args, "risk": "已核对"})

    @skipUnless(os.getenv("PROBE_TEST_OPENEXP"), "requires local openEXP")
    def test_real_openexp_executor_inert_visa(self):
        python, code = instruments._paths()
        result = subprocess.run(
            [python, "-B", "-I", Path(__file__).with_name("openexp_rack_offline.py"), code],
            capture_output=True,
            check=False,
            timeout=45,
        )
        self.assertEqual(result.returncode, 0, result.stderr[-1700:])

    @skipUnless(os.getenv("PROBE_TEST_OPENEXP"), "requires local openEXP")
    def test_replay_and_cancellation(self):
        plan = {
            "slots": [{"id": "a", "model": "DM3068"}],
            "steps": [{"id": str(i), "slot": "a", "op": "measure_voltage", "params": {}} for i in range(8)],
        }
        ticket = bench.request({"action": "preview", "plan": plan, "mode": "demo"})["ticket"]
        args = {"action": "start", "mode": "demo", "confirmed": True, "ticket": ticket}
        job = bench.request(args)["job"]
        with self.assertRaises(ValueError):
            bench.request(args)
        bench.request({"action": "stop", "job": job})
        for _ in range(150):
            current = bench.request({"action": "status", "job": job})
            if current["status"] != "running":
                break
            time.sleep(0.1)
        self.assertEqual(current["status"], "stopped")
        self.assertFalse(instruments._BUSY.locked())

    def test_workspace_requires_confirmation_and_single_known_entry_point(self):
        from unittest.mock import Mock

        process = Mock()
        process.wait.side_effect = subprocess.TimeoutExpired("test", 0.6)
        process.poll.return_value = None
        with (
            patch.object(bench, "_workbench", None),
            patch.object(
                instruments, "_paths", return_value=(Path("configured-python"), Path("source/code"))
            ),
            patch.object(subprocess, "Popen", return_value=process) as popen,
        ):
            with self.assertRaises(ValueError):
                bench.request({"action": "workspace"})
            with instruments._BUSY, self.assertRaises(ValueError):
                bench.request({"action": "workspace", "confirmed": True})
            self.assertEqual(
                bench.request({"action": "workspace", "confirmed": True, "path": "untrusted"}),
                {"opened": True},
            )
            with self.assertRaises(ValueError):
                bench.request({"action": "workspace", "confirmed": True})
            self.assertNotIn("untrusted", str(popen.call_args))
            self.assertEqual(popen.call_count, 1)

    @skipUnless(os.getenv("PROBE_TEST_OPENEXP"), "requires local openEXP")
    def test_import_never_executes_and_last_has_no_ticket(self):
        plan = {
            "slots": [{"id": "a", "model": "DM3068", "address": "USB0::0x0001::0x0001::offline::INSTR"}],
            "steps": [{"id": "t", "slot": "a", "op": "measure_voltage", "params": {}}],
        }
        with patch.object(bench, "_jobs", {}):
            payload = bench.request({"action": "export", "plan": plan})
            result = bench.request(dict(action="import", **payload))
            self.assertEqual(result["plan"]["steps"][0]["op"], "measure_voltage")
            self.assertEqual(bench.request({"action": "last"}), {})
            p = bench.prepare({"mode": "demo", "plan": plan})
            j = bench.start({"mode": "demo", "ticket": p["ticket"], "confirmed": True})
            for _ in range(100):
                r = bench.request({"action": "last"})
                if r["job"]["status"] != "running":
                    break
                time.sleep(0.1)
            self.assertEqual(r["job"]["job"], j["job"])
            self.assertNotIn("ticket", r)
            self.assertEqual(r["job"]["status"], "success")
            self.assertNotIn("offline", str(r["rows"]))

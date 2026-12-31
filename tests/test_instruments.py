"""Offline tests. Opt in to the real openEXP code with PROBE_TEST_OPENEXP=1."""

import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from server import instruments as bridge


def request(**overrides):
    item = {"model": "DM3068", "resource": "TCPIP0::192.0.2.1::INSTR",
            "quantity": "dc_voltage", "confirmed": True}
    return {**item, **overrides}


class ContractTest(unittest.TestCase):
    def test_confirmation_and_whitelist(self):
        with patch.object(bridge, "_run") as run:
            for bad in [None, {}, request(confirmed=False), request(confirmed=1),
                        request(model=[]), request(quantity={}), request(resource="a\n"),
                        request(quantity="set_voltage"), request(action="reset"),
                        request(python="/foo"), request(command="reset")]:
                with self.subTest(bad=bad), self.assertRaises(ValueError):
                    bridge.measure(bad)
            run.assert_not_called()

    def test_scope_requires_exact_channel_and_quantity(self):
        scope = request(model="DS1054Z", quantity="frequency")
        invalid = [scope, request(channel=1), request(quantity="peak_to_peak"),
                   request(model="DS1104Z", channel=1), {**scope, "channel": 1, "confirmed": False}]
        invalid.extend({**scope, "channel": bad} for bad in (0, 5, 1.0, True, "1", None))
        with patch.object(bridge, "_run") as run:
            for bad in invalid:
                with self.subTest(bad=bad), self.assertRaises(ValueError):
                    bridge.measure(bad)
            run.assert_not_called()

    def test_scope_rejects_write_and_unbound_channel(self):
        op = SimpleNamespace(mode="query", unit="V", uses_channel=True, before=[], is_write=True)
        profile = SimpleNamespace(actions={"measure_vpp": op}, channels=4)
        profiles = SimpleNamespace(PROFILES={"DS1054Z": profile})
        payload = request(model="DS1054Z", channel=1, quantity="peak_to_peak")
        with self.assertRaises(ValueError):
            bridge._sdk_call(payload, None, profiles)
        op.is_write = False
        for command in (":QUERY? VPP,CHAN1", ":WRITE;:QUERY? VPP,CHAN1", ":WRITE"):
            profiles.preview = lambda *args: ("*IDN?", command)
            with self.subTest(command=command), self.assertRaises(ValueError):
                bridge._sdk_call(payload, None, profiles)

    def test_busy_and_failure_do_not_queue_or_retry(self):
        with patch.object(bridge, "_run", side_effect=RuntimeError("error")) as run:
            with bridge._BUSY, self.assertRaisesRegex(RuntimeError, "已有测量"):
                bridge.measure(request())
            run.assert_not_called()
            with self.assertRaisesRegex(RuntimeError, "error"):
                bridge.measure(request())
            run.assert_called_once()
            self.assertFalse(bridge._BUSY.locked())

    def test_no_sdk_no_devices(self):
        with patch.object(bridge, "_paths", side_effect=ValueError("missing")):
            self.assertEqual(bridge.status(), {"available": False, "message": "missing", "models": []})

    def test_unverified_plan_cannot_reach_a_transport(self):
        op = SimpleNamespace(mode="query", unit="V", uses_channel=False, before=[])
        profile = SimpleNamespace(actions={"measure_voltage": op})
        profiles = SimpleNamespace(PROFILES={"DM3068": profile})
        self.assertFalse(bridge._supported(profiles, "DM3068", "dc_voltage"))
        op.before = [("mode?", "function_DCV")]
        profiles.preview = lambda *args: ("identity?", "mode?", "write;read?")
        with self.assertRaises(ValueError):
            bridge._sdk_call(request(), None, profiles)


@unittest.skipUnless(os.getenv("PROBE_TEST_OPENEXP") == "1", "requires the trusted local SDK")
class OpenExpOfflineTest(unittest.TestCase):
    """Run openEXP's real guard, dispatch and response parser on an inert transport."""

    @classmethod
    def setUpClass(cls):
        _, code = bridge._paths()
        with patch.object(sys, "path", [str(code), *sys.path]):
            from detector_gui import bench_blocks, bench_profiles
            from instrument_control.transport import visa_transport
        cls.blocks = bench_blocks
        cls.profiles = bench_profiles
        cls.transport = visa_transport

    def setUp(self):
        self.events = []
        self.replies = []
        events, replies = self.events, self.replies

        class InertTransport:
            def __init__(self, resource, **kwargs):
                events.append(resource)

            def open(self):
                events.append("opened")

            def close(self):
                events.append("closed")

            def query(self, command):
                events.append(command.decode().strip())
                return replies.pop(0).encode()

        fake = patch.object(self.transport, "VisaTransport", InertTransport)
        fake.start()
        self.addCleanup(fake.stop)

    def call(self, payload):
        return bridge._sdk_call(payload, self.blocks, self.profiles)

    def test_discovery_has_no_io(self):
        catalog = {m["id"]: m for m in self.call(None)["models"]}
        self.assertEqual(len(catalog), 6)
        for model, item in catalog.items():
            kind, channels = ("scope", 4) if model.startswith("DS") else ("meter", 1)
            self.assertEqual((item["kind"], item["channels"]), (kind, channels))
            if kind == "scope":
                self.assertEqual(item["quantities"], ["frequency", "peak_to_peak"])
        self.assertEqual(self.events, [])

    def test_all_profile_readings_are_queries(self):
        for model in ("DM3068", "DM3058E", "DM3058"):
            for quantity, panel, unit in (("frequency", "FREQ", "Hz"), ("resistance", "2WR", "Ω"),
                                           ("dc_voltage", "DCV", "V")):
                with self.subTest(model=model, quantity=quantity):
                    self.events.clear()
                    identity = f"RIGOL TECHNOLOGIES,{model},test,offline"
                    self.replies[:] = [identity, panel, "+3.301E+0"]
                    payload = request(model=model, quantity=quantity)
                    self.assertEqual(self.call(payload), {"model": model, "value": 3.301,
                                     "quantity": quantity, "unit": unit, "identity": identity})
                    plan = self.profiles.preview(model, bridge._QUANTITIES[quantity][0])
                    self.assertEqual(self.events, [payload["resource"], "opened", *plan, "closed"])

    def test_scope_channels_and_quantities(self):
        for model in ("DS1054Z", "DS1104Z", "DS1074Z"):
            for quantity, unit, token in (("frequency", "Hz", "FREQ"), ("peak_to_peak", "V", "VPP")):
                for channel in range(1, 5):
                    with self.subTest(model=model, channel=channel, quantity=quantity):
                        self.events.clear()
                        identity = f"RIGOL TECHNOLOGIES,{model},test,offline"
                        self.replies[:] = [identity, "+3.301E+0"]
                        payload = request(model=model, quantity=quantity, channel=channel)
                        self.assertEqual(self.call(payload), {"model": model, "value": 3.301,
                                         "quantity": quantity, "unit": unit, "identity": identity,
                                         "channel": channel})
                        self.assertEqual(self.events, [payload["resource"], "opened", "*IDN?",
                                         f":MEAS:ITEM? {token},CHAN{channel}", "closed"])

    def test_scope_mismatch_and_invalid_data_close_session(self):
        identity = "RIGOL,DS1054Z,offline"
        payload = request(model="DS1054Z", quantity="frequency", channel=3)
        for responses in (["RIGOL,DS1104Z,wrong"], [identity, "9.9E+37"], [identity, "-1"]):
            with self.subTest(responses=responses):
                self.events.clear()
                self.replies[:] = responses
                with self.assertRaises(ValueError):
                    self.call(payload)
                self.assertEqual(self.events[-1], "closed")
                self.assertEqual(len(self.events), len(responses) + 3)

    def test_bad_address_before_open(self):
        with self.assertRaises(ValueError):
            self.call(request(resource="TCPIP0::host::INSTR;reset"))
        self.assertEqual(self.events, [])

    def test_abort_and_close(self):
        identity = "RIGOL,DM3068,offline"
        for responses in (["RIGOL,DM3058,wrong"], [identity, "ACI"],
                          [identity, "DCV", "NaN"], [identity, "DCV", "9.9E+37"],
                          [identity, "DCV", "not-a-number"]):
            with self.subTest(responses=responses):
                self.events.clear()
                self.replies[:] = responses
                with self.assertRaises(ValueError):
                    self.call(request())
                self.assertEqual(self.events[-1], "closed")
                self.assertEqual(len(self.events), len(responses) + 3)

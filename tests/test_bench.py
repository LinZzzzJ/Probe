import os
from unittest import TestCase, skipUnless
from unittest.mock import patch

from server import bench


class CatalogTest(TestCase):
    def test_only_fixed_catalog_payload(self):
        with patch.object(bench, "offline", return_value={}) as worker:
            bench.request({"action": "catalog", "code": "ignored"})
            worker.assert_called_once_with({"action": "catalog"})
        with self.assertRaises(ValueError):
            bench.request({"action": "write"})

    @skipUnless(os.getenv("PROBE_TEST_OPENEXP"), "requires local openEXP")
    def test_registry_including_dedicated_and_no_placeholder_drivers(self):
        catalog = bench.request({"action": "catalog"})
        devices = {d["model"]: d for d in catalog["devices"]}
        self.assertGreaterEqual(catalog["counts"]["visa"], 210)
        self.assertGreaterEqual(catalog["counts"]["actions"], 9973)
        self.assertGreaterEqual(catalog["counts"]["blocks"], 255)
        self.assertNotIn("BDM_36F8", devices)
        self.assertTrue({"DG5251", "BDM_64A8ET", "DPS-6005DU", "MSO64", "DG5351"} <= set(devices))
        for d in devices.values():
            self.assertTrue(d["ops"])
            self.assertEqual(len({o["key"] for o in d["ops"]}), len(d["ops"]))
        self.assertTrue(
            {"measure_voltage", "dm3068.measure_voltage"} <= {o["key"] for o in devices["DM3068"]["ops"]}
        )
        self.assertLess(
            next(o for o in devices["DP831"]["ops"] if o["key"] == "set_voltage")["limits"][2][0], 0
        )

    @skipUnless(os.getenv("PROBE_TEST_OPENEXP"), "requires local openEXP")
    def test_diagnose_rejects_duplicate_addresses_without_io(self):
        s = dict(model="DM3068", address="USB0::0x0001::0x0001::offline::INSTR")
        result = bench.request(dict(action="diagnose", slots=[s, s, dict(model="DM3068", address="")]))
        self.assertIn("重复", result["issues"][0])
        self.assertEqual(result["issues"][1], result["issues"][0])
        self.assertTrue(result["issues"][2])
        with self.assertRaises(ValueError):
            bench.request(dict(action="ports"))

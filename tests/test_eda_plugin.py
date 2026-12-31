from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock
from zipfile import ZipFile

from plugins.kicad.probe_export import export_project, register
from server.eda import parse_files


EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class PluginTests(unittest.TestCase):
    def test_export_and_import(self):
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)
            extra = directory / "Detail.kicad_sch"
            extra.write_text("(kicad_sch)", encoding="utf-8")
            zip_path = directory / "out.zip"
            expected = ["Pulse.kicad_pcb", "Pulse.kicad_sch", extra.name]
            pcb = EXAMPLES / "Pulse.kicad_pcb"
            self.assertEqual(export_project(pcb, zip_path, [extra]), expected)
            with ZipFile(zip_path) as z:
                self.assertEqual(z.namelist(), expected)
            board = parse_files({"demo.zip": zip_path.read_bytes()})
            self.assertEqual(board["schematic"]["matched"], 15)
            with self.assertRaises(FileExistsError):
                export_project(pcb, zip_path)

    def test_other_file_extensions_rejected(self):
        with TemporaryDirectory() as tmp:
            zip_path = Path(tmp) / "out.zip"
            with self.assertRaises(ValueError):
                export_project(EXAMPLES / "Pulse.kicad_pcb", zip_path, [EXAMPLES / "Pulse.zip"])
            self.assertFalse(zip_path.exists())

    def test_mock_pcbnew_action(self):
        actions = []

        class Action:
            def register(self):
                self.defaults()
                actions.append(self)

        with TemporaryDirectory() as tmp:
            dest = Path(tmp) / "plugin.zip"
            wx = MagicMock()
            wx.MessageBox.return_value = wx.YES
            dialog = wx.FileDialog.return_value.__enter__.return_value
            dialog.ShowModal.return_value = wx.ID_OK
            dialog.GetPath.return_value = str(dest)
            board = SimpleNamespace(GetFileName=lambda: str(EXAMPLES / "Pulse.kicad_pcb"))
            register(SimpleNamespace(ActionPlugin=Action, GetBoard=lambda: board), wx)
            actions[0].Run()
            self.assertTrue(dest.exists())
            with ZipFile(dest) as z:
                self.assertEqual(z.namelist(), ["Pulse.kicad_pcb", "Pulse.kicad_sch"])


if __name__ == "__main__":
    unittest.main()

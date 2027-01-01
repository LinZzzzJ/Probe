import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from server import desktop_update as worker


@unittest.skipUnless(shutil.which("git"), "Git required")
class SourceUpdate(unittest.TestCase):
    def test_trial_before_merge_and_local_changes(self):
        with tempfile.TemporaryDirectory() as temp:
            repo = Path(temp) / "project"
            upstream = Path(temp) / "origin.git"

            def git(*args):
                subprocess.run(["git", *args], cwd=temp, check=True, capture_output=True)

            git("init", "-b", "main", upstream)
            git("-C", upstream, "config", "user.name", "Test")
            git("-C", upstream, "config", "user.email", "test@example.invalid")
            (upstream / "run.py").write_text("first")
            git("-C", upstream, "add", "run.py")
            git("-C", upstream, "commit", "-m", "initial")
            git("clone", upstream.as_uri(), repo)
            (upstream / "run.py").write_text("next")
            git("-C", upstream, "commit", "-am", "update")
            local = repo / "run.py"
            (repo / "notes").write_text("keep")
            with patch.object(worker, "ORIGIN", upstream.as_uri()), patch.object(worker, "trial") as trial:
                local.write_text("mine")
                with self.assertRaises(ValueError):
                    worker.source(repo, "git")
                trial.assert_not_called()
                self.assertEqual(local.read_text(), "mine")
                local.write_text("first")
                trial.side_effect = ValueError("bad build")
                with self.assertRaisesRegex(ValueError, "bad build"):
                    worker.source(repo, "git")
                self.assertEqual(local.read_text(), "first")
                trial.side_effect = lambda path: self.assertEqual((path / "run.py").read_text(), "next")
                self.assertTrue(worker.source(repo, "git"))
                self.assertEqual(local.read_text(), "next")
                self.assertEqual((repo / "notes").read_text(), "keep")
                self.assertFalse(worker.source(repo, "git"))

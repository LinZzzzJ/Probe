import hashlib
import json
from pathlib import Path
import tempfile
from unittest import TestCase
from unittest.mock import patch
from server import updates


class UpdateTest(TestCase):
    def setUp(self):
        self.tag = '10.0.0'
        self.name = 'Probe-10.0.0-windows-x64.zip'
        self.digest = 'sha256:' + hashlib.sha256(b'zip').hexdigest()
        self.asset = dict(size=3, name=self.name, digest=self.digest,
                          browser_download_url='https://github.com/LinZzzzJ/Probe/releases/download/v10.0.0/' + self.name)
        self.download = dict(action='download', version=self.tag, digest=self.digest)

    def meta(self):
        return json.dumps(dict(tag_name='v'+self.tag, assets=[self.asset]))

    def test_requires_observed_newer_release(self):
        with patch.object(updates, 'fetch', return_value=self.meta()) as fetch:
            self.assertTrue(updates.check(dict(action='check'), '9.9.9')['newer'])
            self.assertFalse(updates.check(dict(action='check'), self.tag)['newer'])
            with self.assertRaises(ValueError):
                updates.check({**self.download,'digest':'other'}, '9.0.0')
            self.assertEqual(fetch.call_count, 3)
            self.assertEqual(fetch.call_args.args[0], updates.LATEST)

    def test_wrong_url_and_redirect_refused(self):
        self.asset['browser_download_url'] = 'https://example.org'
        with patch.object(updates, 'fetch', return_value=self.meta()), self.assertRaises(ValueError):
            updates.check(dict(action='check'), '1.2.3')
        with self.assertRaises(ValueError):
            updates.GitHubRedirect().redirect_request(None,None,None,None,None,'http://localhost')

    def test_verified_file_only_no_overwrite(self):
        with tempfile.TemporaryDirectory() as t, patch.object(Path, 'home', return_value=Path(t)):
            path = Path(t)/'Downloads'/self.name
            with patch.object(updates, 'fetch', side_effect=[self.meta(), b'bad']), self.assertRaises(ValueError):
                updates.check(self.download, '1.2.3')
            self.assertFalse(path.exists())
            with patch.object(updates, 'fetch', side_effect=[self.meta(), b'zip', self.meta()]):
                updates.check(self.download, '1.2.3')
                self.assertEqual(path.read_bytes(), b'zip')
                with self.assertRaises(ValueError):
                    updates.check(self.download, '1.2.3')

    def test_new_lineage_has_its_own_stable_release(self):
        item = dict(self.asset, name=self.name.replace("10.0.0","1.0.0"),
                    browser_download_url=self.asset["browser_download_url"].replace("10.0.0","1.0.0").replace("v1.0.0/","v1.0.0-ga/"))
        for tag, newer in (("v1.0.0", False), ("v1.0.0-ga",True)):
            response = json.dumps(dict(tag_name=tag,assets=[item]))
            with patch.object(updates,"fetch",return_value=response):
                self.assertEqual(updates.check({"action":"check"},"0.5.1")["newer"],newer)

from base64 import b64encode
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from threading import Thread
from unittest import TestCase
from unittest.mock import patch
import run


class LocalServer(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = run.ProbeServer(("127.0.0.1", 0), run.Handler)
        cls.http.dev = False
        cls.thread = Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join(timeout=3)

    def request(self, path, payload=None, **headers):
        conn = HTTPConnection("127.0.0.1", self.http.server_port, timeout=5)
        try:
            if payload is not None:
                headers.setdefault('Content-Type', 'application/json')
                conn.request("POST", path, json.dumps(payload), headers)
            else:
                conn.request("GET", path, headers=headers)
            response = conn.getresponse()
            return response.status, response.read()
        finally:
            conn.close()

    def test_single_listener(self):
        # A second launch must also exclude older launchers using SO_REUSEADDR.
        for server in (run.ProbeServer, ThreadingHTTPServer):
            with self.subTest(server=server), self.assertRaises(OSError):
                with server(self.http.server_address, run.Handler):
                    self.fail("Two servers accepted the same loopback port")

    def test_desktop_reuses_healthy_service(self):
        port = self.http.server_port
        args = ["run.py", "--desktop", "--port", str(port)]
        with (
            patch("sys.argv", args),
            patch.object(run, "STATIC", run.ROOT),
            patch.object(run, "desktop") as desktop,
            patch.object(run.ProbeServer, "serve_forever") as serve,
        ):
            run.main()
            serve.assert_not_called()
            desktop.assert_called_once_with(f"http://127.0.0.1:{port}/")

    def test_import_sample(self):
        data = self.request('/api/example')[1]
        code, result = self.request('/api/import', {'files': [
            {'name': 'Pulse.zip', 'content': b64encode(data).decode('ascii')}]})
        board = json.loads(result)
        self.assertEqual(code, 200)
        self.assertEqual(board['schematic']['matched'], 15)

    def test_unknown_or_invalid_input(self):
        self.assertEqual(self.request('/api/import', {'files': []})[0], 400)
        self.assertEqual(self.request('/api/import', {'files': [{'name': 'bad.zip', 'content': '*'}]})[0], 400)
        self.assertEqual(self.request('/api/ai', {'action': 'unknown'})[0], 400)
        self.assertEqual(self.request('/api/measure', {'confirmed': False})[0], 400)

    def test_no_cross_site_requests(self):
        with patch('server.instruments.measure') as measure:
            for header in [{'Host': 'example.invalid'}, {'Origin':'https://example.invalid'},
                           {'Sec-Fetch-Site':'cross-site'}, {'Content-Type':'text/plain'}]:
                self.assertEqual(self.request('/api/measure', {}, **header)[0], 403)
            measure.assert_not_called()

    def test_missing_launch_asset_is_not_cached(self):
        conn = HTTPConnection("127.0.0.1", self.http.server_port, timeout=5)
        try:
            conn.request("GET", "/assets/main-missing.js")
            response = conn.getresponse()
            self.assertEqual(response.status, 404)
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
        finally:
            conn.close()

    def test_no_config_access(self):
        for path in ['/../.openexp.local.json', '/%2E%2E/run.py', '/.openexp.local.json']:
            self.assertEqual(self.request(path)[0], 404)

    def test_ai_forwarding(self):
        with patch('server.ai.ask', return_value={'answer':'测试完成'}) as ask:
            data = {'action':'ask', 'question':'check'}
            code, result = self.request('/api/ai', data)
            self.assertEqual(code, 200)
            self.assertEqual(json.loads(result)['answer'],'测试完成')
            ask.assert_called_once_with(data)

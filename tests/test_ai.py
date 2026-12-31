"""AI adapter tests. The only HTTP destination is an ephemeral loopback server."""

import json
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from unittest.mock import patch

from server import ai


def _chat(text):
    return {"choices": [{"message": {"content": text}}]}


class _FakeModel(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.received.append((self.path, self.headers, body))
        self.send_response(self.server.status)
        if self.server.status == 302:
            self.send_header("Location", "/must-not-follow")
        reply = self.server.reply
        if not isinstance(reply, bytes):
            reply = json.dumps(reply).encode()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(reply)))
        self.end_headers()
        self.wfile.write(reply)


class AiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), _FakeModel)
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def setUp(self):
        self.server.status = 200
        self.server.reply = _chat("请核对标准。")
        self.server.received = []
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        self.config = {
            "provider": "openai", "baseUrl": self.url, "model": "sample-model",
            "apiKey": "fake-secret", "action": "ask", "question": "当前电压正常吗？",
            "context": {
                "value": 0, "expected": "未确认", "source": "模拟",
                "raw": "private-file", "notes": {"nested": "path"},
            },
        }

    def test_openai_messages_and_context_allowlist(self):
        self.assertEqual(ai.ask(self.config), {"answer": "请核对标准。"})
        path, headers, body = self.server.received[0]
        self.assertEqual(path, "/v1/chat/completions")
        self.assertEqual(headers.get("Authorization"), "Bearer fake-secret")
        self.assertEqual(body["model"], "sample-model")
        self.assertNotIn("fake-secret", json.dumps(body))
        self.assertNotIn("tools", body)
        self.assertEqual(body["messages"][0]["role"], "system")
        content = json.loads(body["messages"][1]["content"])
        self.assertEqual(content["question"], self.config["question"])
        self.assertEqual(content["context"], {"value": 0, "expected": "未确认", "source": "模拟"})

    def test_test_has_no_board_data_or_user_question(self):
        config = dict(self.config, action="test", baseUrl=self.url + "/v1/", apiKey="")
        self.assertEqual(ai.ask(config), {"answer": "连接成功"})
        path, headers, body = self.server.received[0]
        self.assertEqual(path, "/v1/chat/completions")
        self.assertNotIn("Authorization", headers)
        self.assertEqual(body["messages"], [{"role": "user", "content": "仅回复 OK"}])

    def test_anthropic_and_complete_url(self):
        self.server.reply = {"content": [
            {"type": "thinking", "thinking": "hidden"},
            {"type": "text", "text": "核对电源型号"},
            {"type": "text", "text": "查看规格"},
        ]}
        config = dict(self.config, provider="anthropic", baseUrl=self.url + "/proxy/v1/messages/")
        self.assertEqual(ai.ask(config), {"answer": "核对电源型号\n查看规格"})
        path, headers, body = self.server.received[0]
        self.assertEqual(path, "/proxy/v1/messages")
        self.assertEqual(headers.get("x-api-key"), "fake-secret")
        self.assertIn("anthropic-version", headers)
        self.assertNotIn("Authorization", headers)
        self.assertGreater(body["max_tokens"], 0)
        self.assertIn("system", body)
        self.assertEqual(body["messages"][0]["role"], "user")

    def test_redacted_echo_and_content_parts(self):
        self.server.reply = _chat([{"type": "text", "text": "回显 fake-secret"}])
        config = dict(self.config, baseUrl=self.url + "/service/chat/completions/")
        self.assertEqual(ai.ask(config), {"answer": "回显 [已隐藏]"})
        self.assertEqual(self.server.received[0][0], "/service/chat/completions")

    def test_provider_errors_and_redirects_are_sanitized(self):
        self.server.reply = {"error": "fake-secret"}
        for status in (302, 400, 401, 403, 404, 429, 500):
            with self.subTest(status=status):
                self.server.status = status
                self.server.received = []
                with self.assertRaises(ValueError) as err:
                    ai.ask(self.config)
                self.assertNotIn("fake-secret", str(err.exception))
                self.assertEqual(len(self.server.received), 1)

    def test_invalid_reply(self):
        for reply in (b"not json", _chat(None), {}, [], _chat("  "), {"choices": []}):
            with self.subTest(reply=reply):
                self.server.reply = reply
                with self.assertRaises(ValueError):
                    ai.ask(self.config)

    @patch.object(ai, "_MAX_REPLY", 32)
    def test_size_limit(self):
        with self.assertRaisesRegex(ValueError, "过大"):
            ai.ask(self.config)

    @patch.object(ai, "_post")
    def test_validate_before_opening_connection(self, post):
        for invalid in (
            {"baseUrl": "file:///some/secret"}, {"baseUrl": "http://example.com"},
            {"baseUrl": "http://localhost.example.com/v1"}, {"baseUrl": "https://user:pass@host"},
            {"baseUrl": "https://example.com/?apiKey=key"}, {"baseUrl": "https://host:99999"},
            {"baseUrl": "https://["}, {"baseUrl": ""}, {"provider": "unknown"},
            {"question": ""}, {"question": "x" * 2001}, {"apiKey": "secret\nX-header: bad"},
            {"model": ""}, {"context": ["not", "object"]}, {"action": "run"},
        ):
            with self.subTest(invalid=invalid):
                with self.assertRaises(ValueError):
                    ai.ask(dict(self.config, **invalid))
        post.assert_not_called()

    def test_https_path_and_ipv6(self):
        self.assertEqual(
            ai._endpoint("https://example.org/gateway/v2", "openai"),
            ("https", "example.org", None, "/gateway/v2/chat/completions"),
        )
        self.assertEqual(
            ai._endpoint("http://[::1]:8000/", "anthropic"),
            ("http", "::1", 8000, "/v1/messages"),
        )


if __name__ == "__main__":
    unittest.main()

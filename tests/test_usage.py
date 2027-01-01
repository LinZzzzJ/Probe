import unittest
from unittest.mock import patch
from server import ai


class Counters(unittest.TestCase):
    def test_cache_included_once(self):
        self.assertEqual(ai.counts({"usage": dict(prompt_tokens=120, completion_tokens=15,
            prompt_tokens_details=dict(cached_tokens=30))},False)["usage"]["input"],120)
        self.assertEqual(ai.counts({"usage": dict(input_tokens=90, output_tokens=15,
            cache_read_input_tokens=25,cache_creation_input_tokens=5)},True)["usage"]["input"],120)
    def test_missing_or_invalid(self):
        for u in [None,{},dict(prompt_tokens=True,completion_tokens=20),dict(input_tokens=-1,output_tokens=1)]:
            self.assertEqual(ai.counts({"usage":u}, False),{})
    @patch("server.ai._post")
    def test_invalid_response_preserves_consumption(self, post):
        post.return_value={"usage":dict(prompt_tokens=29,completion_tokens=11)}
        with self.assertRaises(ValueError) as exc:
            ai.ask(dict(action="test",baseUrl="http://localhost",model="example"))
        self.assertEqual(exc.exception.usage['usage']['output'],11)

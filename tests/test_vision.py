import unittest
import json
from unittest.mock import patch
from server import ai

PAYLOAD = dict(baseUrl="http://localhost:8888", model="example", task="vision", action="review",
               image="/9j/2Q==", consent=True, question="check", evidence=[dict(id="E1", text="U1")])


class Vision(unittest.TestCase):
    @patch("server.ai._post")
    def test_both_formats_and_single_request(self, post):
        for provider in ("anthropic","openai"):
            answer=json.dumps(dict(summary="review", claims=[],order=[],missing=[]))
            post.return_value={"content":answer,"choices":[dict(message=dict(content=answer))]}
            self.assertIn("study",ai.ask(dict(PAYLOAD,provider=provider)))
            data=post.call_args.args[-1]['messages'][-1]['content']
            self.assertEqual(data[0]['type'],'image' if provider=='anthropic' else 'image_url')
            self.assertNotIn("image",json.loads(data[1]['text']))
    @patch("server.ai._post")
    def test_requires_opt_in_and_local_data(self, post):
        for change in [dict(consent=False),dict(image='https://example.org/foo.jpg'),dict(image='AAA=')]:
            with self.assertRaises(ValueError):
                ai.ask(dict(PAYLOAD,**change))
        post.assert_not_called()

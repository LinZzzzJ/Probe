import json
import unittest
from unittest.mock import patch
from server import ai, study

SAMPLE = dict(summary="待确认", claims=[dict(title="可能原因", why="检查依据", refs=["E1"], test="S2")],
              order=["S2"], missing=["规格"])
REQUEST = dict(action="review", baseUrl="http://127.0.0.1:12345", model="fake", task="plan", question="排查",
               evidence=[dict(id="S2",text="步骤"),dict(id="E1",text="记录",resource="PRIVATE")])


class Review(unittest.TestCase):
    @patch("server.ai._post")
    def test_supported_protocols(self, post):
        response = json.dumps({**SAMPLE, "command":"DENIED"})
        for provider in ("anthropic","openai"):
            post.return_value={"content": response,"choices":[{"message":{"content":response}}]}
            self.assertEqual(ai.ask({**REQUEST,"provider":provider}),{"study":SAMPLE})
            self.assertNotIn("PRIVATE",json.dumps(post.call_args.args[-1]))

    def test_second_opinion_is_not_evidence(self):
        _, prompt, keys = study.request({**REQUEST, "task":"critique","prior":"alternative"}, "check")
        self.assertIn("alternative", prompt)
        self.assertEqual(keys, {"S2", "E1"})
        with self.assertRaises(ValueError):
            study.request({**REQUEST, "task":"critique"}, "check")

    def test_followup_does_not_treat_old_opinions_as_measurements(self):
        _, prompt, keys = study.request({**REQUEST, "task": "followup", "prior": "E100 original hypothesis"}, "check")
        self.assertEqual(keys, {"E1", "S2"})
        self.assertIn("E100", json.loads(prompt)["unverifiedPriorOpinion"])
        with self.assertRaises(ValueError):
            study.parse(json.dumps({**SAMPLE, "claims":[dict(title="x", why="y", refs=["E100"])]}), keys)
        with self.assertRaises(ValueError):
            study.request({**REQUEST,"task":"followup"}, "check")
        with self.assertRaises(ValueError):
            study.parse(json.dumps({**SAMPLE,"summary":chr(0xd800)}), keys)

    def test_specs_need_exact_document_quote(self):
        ref = dict(ref="E1",quote="3.1 - 3.5 V",kind="推荐工作条件",pin="VDD",condition="check")
        raw = json.dumps({"specs":[ref]})
        self.assertEqual(study.parse(raw, {"E1":"VDD 3.1 - 3.5 V"}), [ref])
        with self.assertRaises(ValueError):
            study.parse(raw, {"E1":"VDD 3.1 - 3.7 V"})

    def test_foreign_and_duplicate_references_rejected(self):
        for order in [["S3"],["S2","S2"],["E1"]]:
            with self.assertRaises(ValueError):
                study.parse(json.dumps({**SAMPLE,"order":order}), {"S2","E1"})
        with self.assertRaises(ValueError):
            study.parse(json.dumps(SAMPLE),{"S2"})

    @patch("server.ai._post")
    def test_invalid_evidence_before_request(self, post):
        with self.assertRaises(ValueError):
            ai.ask({**REQUEST,"evidence":[{"id":"cmd","text":"anything"}]})
        post.assert_not_called()

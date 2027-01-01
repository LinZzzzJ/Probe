from unittest import TestCase
from unittest.mock import Mock, patch
from server import instruments as bridge


class Transfer(TestCase):
    def setUp(self):
        self.request = dict(model="MSO54", resource="USB::fake", channel=2, confirmed=True, wave=True)
        self.sdk, self.blocks = Mock(), Mock()
        scope = self.sdk.MSO54.return_value
        scope.identify.return_value = "TEKTRONIX,MSO54,DEMO"
        scope.get_channel_scale.return_value = 1
        scope.get_record_length.return_value = 10
        scope.read_waveform.return_value = ([0,.01,.02],[1,3,1])
        self.scope = scope

    def test_state_and_channel(self):
        result = bridge._read_trace(self.request,self.blocks,self.sdk)
        self.scope.read_waveform.assert_called_once_with(2)
        self.assertEqual(result["v"],[1,3,1])
        self.scope.disconnect.assert_called_once()

    def test_wrong_identity_excludes_transfer(self):
        self.scope.identify.return_value = "TEKTRONIX,MSO64"
        with self.assertRaises(ValueError):
            bridge._read_trace(self.request,self.blocks,self.sdk)
        self.scope.read_waveform.assert_not_called()
        self.scope.disconnect.assert_called_once()

    @patch("server.instruments._run")
    def test_unknown_or_unconfirmed_never_sent(self, run):
        for change in [dict(channel=5),dict(confirmed=False),dict(model="other"),dict(command="x")]:
            with self.assertRaises(ValueError):
                bridge.waveform({**self.request,**change})
        run.assert_not_called()

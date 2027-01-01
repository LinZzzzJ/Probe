import os
from pathlib import Path
import subprocess
import time
from unittest import TestCase, skipUnless
from unittest.mock import patch
from server import bench, instruments


class Authorization(TestCase):
    def test_unreviewed_mode_or_write_disallowed(self):
        with patch.object(bench, 'offline', return_value={'rows':[{'sensitive':True}]}):
            p = bench.prepare(dict(mode='live',plan={}))
        args = {'action':'start','mode':'live','ticket':p['ticket'],'confirmed':True}
        for data in [args,{**args,'mode':'demo'},{**args,'ticket':'other'},{**args,'confirmed':1}]:
            with self.assertRaises(ValueError):
                bench.request(data)
        with instruments._BUSY, self.assertRaisesRegex(ValueError,'采集'):
            bench.request({**args,'risk':'已核对'})

    @skipUnless(os.getenv('PROBE_TEST_OPENEXP'), 'requires local openEXP')
    def test_real_openexp_executor_inert_visa(self):
        python, code = instruments._paths()
        result = subprocess.run([python,'-B','-I',Path(__file__).with_name('openexp_rack_offline.py'),code],
                                capture_output=True, timeout=45)
        self.assertEqual(result.returncode,0,result.stderr[-1700:])

    @skipUnless(os.getenv('PROBE_TEST_OPENEXP'), 'requires local openEXP')
    def test_replay_and_cancellation(self):
        plan=dict(slots=[dict(id='a',model='DM3068')],steps=[
            dict(id=str(i),slot='a',op='measure_voltage',params={}) for i in range(8)])
        ticket=bench.request(dict(action='preview',plan=plan,mode='demo'))['ticket']
        args=dict(action='start',mode='demo',confirmed=True,ticket=ticket)
        job=bench.request(args)['job']
        with self.assertRaises(ValueError):
            bench.request(args)
        bench.request(dict(action='stop',job=job))
        for _ in range(150):
            current=bench.request(dict(action='status',job=job))
            if current['status']!='running':break
            time.sleep(.1)
        self.assertEqual(current['status'],'stopped')
        self.assertFalse(instruments._BUSY.locked())

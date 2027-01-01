"""Execute with the openEXP interpreter, using an inert VISA transport only."""
import sys
import json
from pathlib import Path
sys.path[:0] = [sys.argv[1], str(Path(__file__).resolve().parents[1]/'server')]
from bench_sdk import catalog
from bench_plan import script
lib = json.loads(json.dumps(catalog()))
def example(*pairs):
 slots={m:dict(id=m,model=m,address="USB0::0x0001::0x0001::"+str(i)+"::INSTR") for i,(m,k) in enumerate(pairs)}
 return dict(slots=list(slots.values()),steps=[dict(slot=m,id=str(i),op=k,params=next(o['params'] for d in lib['devices'] if d['model']==m for o in d['ops'] if o['key']==k)) for i,(m,k) in enumerate(pairs)])
from detector_gui import bench_blocks
bad=[];count=0
for d in lib['devices']:
 for op in d['ops']:
  if op['mode']=='native':continue
  for ch in range(1,d['channels']+1) if 'channel' in op['params'] else [1]:
   values=op.get('choices') or op.get('limits',[[None]]*d['channels'])[ch-1]
   for val in values:
    try:
     bench_blocks.validate(dict(model=d['model'],action=op['key'],channel=ch,value=val));count+=1
    except Exception as e:bad.append((d['model'],op['key'],str(e)))
print('visa',count,'failure',len(bad),bad[:2])
problems={}
for d in lib['devices']:
 for op in d['ops']:
  if op['mode']!='native':continue
  try:script(example((d['model'],op['key'])),lib,True)
  except Exception as e:problems[op['key']]=str(e)[:65]
print('special cases',len(problems),str(problems)[:670])
assert not bad and set(problems)=={'capture.start','capture.wait','capture.stop'}
for stop in ('capture.wait','capture.stop'):
    script(example(('UDP Capture','capture.start'),('UDP Capture',stop)),lib,True)
import tempfile,os
from threading import Event
from pathlib import Path
from unittest.mock import patch
from instrument_control.transport import visa_transport as vt
from bench_run import execute
events=[]
class Stub:
 def __init__(self,addr,**kwargs):
  self.model='DM3068' if '::0::' in addr else 'DS1054Z'
 def open(self):self.is_open=True;events.append('open')
 def close(self):self.is_open=False;events.append('close')
 def query(self,cmd):
  events.append(cmd)
  if cmd==b'*IDN?\n':return ('RIGOL,'+self.model+',test,offline').encode()
  return b'DCV' if cmd==b':FUNC?\n' else b'3.3'
plan=example(('DM3068','measure_voltage'),('DS1054Z','measure_vpp'))
origin=os.getcwd()
def run(plan):
 draft,rows=script(plan,lib,False)
 with tempfile.TemporaryDirectory() as t,patch.object(Path,'home',return_value=Path(t)),patch.object(vt,'VisaTransport',Stub):
  try:return execute(draft,rows,events.append,Event())
  finally:os.chdir(origin)

assert run(plan)['status']=='success'
assert len([e for e in events if isinstance(e,dict) and e.get('value')==3.3])==2
assert events.count('close')==2
events.clear()
plan['steps'][0]['gate'] = [1,2]
assert run(plan)['status']=='error'
assert events.count('close')==2
assert not any(isinstance(e,bytes) and b'VPP' in e for e in events)
plan['slots'][1]['address']=plan['slots'][0]['address']
try:
    script(plan,lib,False)
except ValueError:
    pass
else:
    raise AssertionError("conflicting addresses")

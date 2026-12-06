import json
for l in open('qa/perf.jsonl'):
  d=json.loads(l)
  if 'error' in d: print(d); continue
  print(d['label'].ljust(5),'load',d['loadS'],'idle',d['idle']['med'],d['idle']['p90'],'posed',d['posed']['med'],'d3 click/vis/ok',d['d3']['clickMs'],d['d3']['toastVisibleMs'],d['d3']['clickableMs'],'raf',d['d3']['rafDuring']['med'],d['d3']['rafDuring']['max'],'morph',[(m['n'],m['nrm'],m['nz']) for m in d['morph'][::2]],'la',d['la'])

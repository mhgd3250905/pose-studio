import json,sys
r=json.load(open(sys.argv[1])); flt=sys.argv[2] if len(sys.argv)>2 else ''
for k,v in r.items():
  if k=='REST' or flt not in k: continue
  print(k.ljust(22),'  '.join(f"{S}: L{v[S]['L']:4d} n{v[S]['n']:4d} F{v[S]['F']:4d} s{v[S]['secMin']:.3f}" for S in 'LR'))

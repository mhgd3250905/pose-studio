# 派生自 pose-archive/collect.py（7d14a98 的收集规则），只收本轮 5 个目录 + merge-r3 的可复用 tools
import os, re, sys, json, shutil
SRC=(os.environ['PS_JOINT']+'')
PART={'neck-yaw':'neck','spine-twist':'spine','twist-audit':'twist','twist-fix2':'twist','rom-r2':'rom','merge-r3':'merge'}
SKIPDIR=re.compile(r'^(stage|snap|tests|site.*|vendor|perf|node_modules|out|outs?-.*|shots?|qa|build|bak.*|models?|raw.*|tmp|cache|\..*)$')
CODE={'.mjs','.js','.py','.sh','.cjs'}
def keep(rel, full):
    parts=rel.split('/')
    name=parts[-1]; ext=os.path.splitext(name)[1]
    sz=os.path.getsize(full)
    if sz>1_000_000: return False
    # site/ first level: only jointcorr*/jointfix
    if parts[0]=='site' and len(parts)==2:
        return re.match(r'joint(corr.*|fix|twist-.*)\.js$',name) is not None
    for d in parts[:-1]:
        if SKIPDIR.match(d): return False
    if ext in CODE: return True
    if name in ('README.md','REPORT.md','progress.txt','PLAN.md','NOTES.md') or (ext=='.md'): return True
    if ext=='.json' and sz<256_000 and (name.startswith('params') or name=='package.json' or any(p in ('tools','lib','poses','cfg','config') for p in parts[:-1])): return True
    if ext=='.json' and len(parts)==1 and sz<64_000 and name.startswith(('params','poses','cfg')): return True
    return False
out=sys.argv[1]; man=[]
for d,part in PART.items():
    base=os.path.join(SRC,d)
    if not os.path.isdir(base): print('MISSING',d); continue
    for root,dirs,files in os.walk(base):
        relroot=os.path.relpath(root,base)
        dirs[:]=[x for x in dirs if not (x in('node_modules',) or (relroot=='.' and False))]
        for f in files:
            full=os.path.join(root,f); rel=os.path.normpath(os.path.join(relroot,f))
            if os.path.islink(full): continue
            if keep(rel,full):
                dst=os.path.join(out,part,d,rel)
                os.makedirs(os.path.dirname(dst),exist_ok=True); shutil.copy2(full,dst); man.append((part,d,rel,os.path.getsize(full)))

json.dump(man,open(os.path.join(out,'..','manifest-r3.json'),'w'))
print(len(man), sum(m[3] for m in man))

# 逐姿势逐侧逐指标比较两个 ekscan 结果（数值叶子最大绝对差）
import json,sys
a=json.load(open(sys.argv[1])); b=json.load(open(sys.argv[2])); tol=float(sys.argv[3]) if len(sys.argv)>3 else 0
diffs=[]; mx=0; nleaf=0
def walk(x,y,p):
    global mx,nleaf
    if isinstance(x,dict):
        for k in set(x)|set(y):
            if k in ('t','ms','time','dt'): continue
            if k not in x or k not in y: diffs.append((p+'/'+k,'missing')); continue
            walk(x[k],y[k],p+'/'+k)
    elif isinstance(x,list):
        if len(x)!=len(y): diffs.append((p,'len %d %d'%(len(x),len(y)))); return
        for i,(u,v) in enumerate(zip(x,y)): walk(u,v,p+'[%d]'%i)
    elif isinstance(x,(int,float)) and isinstance(y,(int,float)):
        nleaf+=1; d=abs(x-y); mx=max(mx,d)
        if d>tol: diffs.append((p,x,y))
    elif x!=y: diffs.append((p,x,y))
walk(a,b,'')
print(json.dumps({'poses':[len(a),len(b)],'leaves':nleaf,'maxAbsDiff':mx,'nDiff':len(diffs)}))
for d in diffs[:15]: print(d)

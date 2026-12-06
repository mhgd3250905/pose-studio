import json,struct,sys,hashlib
def rd(f):
    b=open(f,'rb').read(); o=12; ch={}
    while o<len(b):
        L,t=struct.unpack('<II',b[o:o+8]); ch[t]=b[o+8:o+8+L]; o+=8+L
    return json.loads(ch[0x4E4F534A]), ch.get(0x004E4942)
A,ab=rd(sys.argv[1]); B,bb=rd(sys.argv[2])
print('BIN old',len(ab),'new',len(bb),'prefix same',bb[:len(ab)]==ab)
for k in ('accessors','bufferViews','buffers','nodes','skins','materials','images','textures'):
    a=A.get(k,[]);b=B.get(k,[]); same=all(json.dumps(a[i],sort_keys=True)==json.dumps(b[i],sort_keys=True) for i in range(len(a))) if k!='buffers' else None
    print(k,len(a),'->',len(b),'orig entries identical' if same else ('' if same is None else 'DIFF'))
for mi,(ma,mb) in enumerate(zip(A['meshes'],B['meshes'])):
    for pi,(pa,pb) in enumerate(zip(ma['primitives'],mb['primitives'])):
        ta=pa.get('targets',[]);tb=pb.get('targets',[])
        same=json.dumps(ta)==json.dumps(tb[:len(ta)])
        oth={k:v for k,v in pa.items() if k!='targets'}==({k:v for k,v in pb.items() if k!='targets'})
        print(f'mesh{mi} prim{pi} targets {len(ta)}->{len(tb)} orig targets same {same} attrs same {oth}', 'new slots %d-%d'%(len(ta),len(tb)-1) if len(tb)>len(ta) else '')
    print('mesh extras/weights same', ma.get('weights')==mb.get('weights')[:len(ma.get('weights',[]))] if ma.get('weights') else 'n/a', 'mesh-level weights len', len(mb.get('weights',[])))
ja=A.get('extras',{}); 
def jfx(J):
    for n in [J]+J['meshes']+J['nodes']+J.get('scenes',[]):
        e=n.get('extras',{})
        if 'jointFix' in e: return e['jointFix']
jA,jB=jfx(A),jfx(B)
print('jointFix keys new',sorted(set(jB)-set(jA)),'changed',[k for k in jA if json.dumps(jA[k])!=json.dumps(jB.get(k))])
print('corrA prim/offset/n',jB['corrA'].get('prim'),jB['corrA'].get('offset'),len(jB['corrA'].get('targets',[])))

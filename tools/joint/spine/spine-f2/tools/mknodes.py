# 结点姿势：G1 腰（spineLower 欧拉 XYZ）xy 面 + xz 面；G2 胸（torso）xy + xz。id = N1-x..-y..-z.. / N2-...
import json,math,sys
def q(ex,ey,ez):
    a,b,c=[math.radians(v)/2 for v in (ex,ey,ez)]; c1,c2,c3=math.cos(a),math.cos(b),math.cos(c); s1,s2,s3=math.sin(a),math.sin(b),math.sin(c)
    return [s1*c2*c3+c1*s2*s3, c1*s2*c3-s1*c2*s3, c1*c2*s3+s1*s2*c3, c1*c2*c3-s1*s2*s3]  # three XYZ
G=json.load(open(sys.argv[1])); out=[{'id':'REST','set':'REST','q':{}}]
for g in G:
  for x in g['xs']:
    for y in g['ys']:
      if x==0 and y==0: continue
      out.append({'id':f"N{g['k']}-x{x:g}-y{y:g}-z0",'set':'SL' if g['k']==1 else 'ST','q':{g['src']:q(x,y,0)},'node':[g['k'],'xy',x,y]})
    for z in g['zs']:
      if z==0: continue
      out.append({'id':f"N{g['k']}-x{x:g}-y0-z{z:g}",'set':'SL' if g['k']==1 else 'ST','q':{g['src']:q(x,0,z)},'node':[g['k'],'xz',x,z]})
json.dump(out,open(sys.argv[2],'w'),indent=0); print(len(out))

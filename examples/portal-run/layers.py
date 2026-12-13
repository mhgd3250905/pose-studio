exec(open('sets.py').read())
def middle(i):
 if i==0:
  for x in range(0,W,660):
   y=R(250,462)
   poly([(x,780),(x+23,y),(x+53,780)],'5f5141')
   for u in range(-130,160,61):
    line([x+25,y+219,x+u,y-20],'544639',13)
    bush(x+u,y-R(5,90),130,['2a5f50','448155','74a83f','a4c94f'])
  for x in range(0,W,40):bush(x,793,R(40,79),['476928','699533','b1c848'])
  for x in range(0,W,5):
   y=R(720,808);line([x,y,x+4,y+39],'75842d',2);dot(x,y,R(2,5),4,C(['fffdeb','ffd64e','e48742']))
  for y in [655,737]:box(0,y,W,17,'796142');box(0,y,W,5,'ffdf9e')
  for x in range(0,W,282):box(x,624,28,201,'977444');box(x,624,9,201,'f1c881')
 if i==1:
  ink='2b2930'
  for x in range(0,W,766):
   box(x,341,13,479,ink);box(x-8,737,29,79,ink);box(x-6,347,26,13,ink)
   poly([(x-18,342),(x-35,245),(x+45,245),(x+29,342)],ink)
   poly([(x-13,334),(x-28,253),(x+36,253),(x+23,334)],'fffdf2');line([x+5,249,x+5,337],ink,5)
   poly([(x-44,246),(x+6,200),(x+54,246)],ink);dot(x+6,198,8,11,ink)
  for x in range(0,W,49):
   line([x,701,x+48,785],ink,4);line([x+48,701,x,785],ink,4)
  for y in [682,696,785,801]:box(0,y,W,8,ink)
 if i==2:
  for x in range(0,W,1010):
   box(x,0,26,813,'1c244d');box(x,0,4,814,'fb9987')
   for y in [90,144]:
    box(x-99,y,221,11,'302855')
    for u in [-76,-26,44,99]:
     box(x+u,y-27,12,34,'353056')
     line([(x+u+k,y-21+int(106*sin(k*pi/1010))) for k in range(0,1012,5)],'272246',3)
  for x in range(0,W,175):box(x,657,12,169,'222042');box(x,657,2,169,'eb94a7')
  for y in [657,717,776]:box(0,y,W,12,'323057');box(0,y,W,3,'ffb093')
 if i==3:
  for x in range(0,W,355):
   y=R(413,714);c='203e44';box(x,y,38,830-y,c);dot(x+19,y,19,20,c);box(x+29,y,5,808-y,'577054')
   for s in [-1,1]:
    v=y+R(21,98);u=x+18+s*58;line([x+20,v+86,u,v+72,u,v],c,27);dot(u,v,14,14,c)
  ridge(809,39,97,'843b32')
  for x in range(0,W,60):
   for j in range(12):poly([(x,844),(x+R(-48,61),R(726,810)),(x+23,851)],C(['47353a','243841','874231']))
def road(i):
 a,b,c,f=[('f5da97','d1a764','a58648','fffad4'),('fffdf7','e4dfd5','6b6966','ffffff'),('a585ac','35305a','342750','ffb68f'),('ffcc7c','d26b43','a44631','ffe599')][i]
 grad(807,H,a,b);box(0,816,W,6,c);box(0,822,W,4,f)
 if i in (1,2):
  for y in [837,994]:
   line([0,y,W,y],c,3)
   for x in range(R(0,251),W,373):line([x,y,x-80,y+157],c,3)
 if i==2:
  for x in range(0,W,537):box(x,1007,316,16,'ffdaaa')
 for j in range(5800):
  x=R(0,W);y=R(829,H);w=R(2,15)
  if i==1:line([x,y,x+R(4,21),y-R(1,5)],c)
  elif i!=2 or j%3==0:dot(x,y,w,R(1,3),C([b,a,c,f]))
 if i in [0,3]:
  for x in range(0,W,12):
   for j in range(5):
    u=x+R(-33,33);y=R(1010,1090);poly([(x,1080),(u,y),(x+17,1080)],C(['324a35','739036','aec035'] if not i else ['773637','b44531','402939']))
    if not i and j==1:dot(u,y,7,6,'ffdf7a')
for i,fn in enumerate([village,oldtown,coast,canyon]):
 random.seed(i+41);np.random.seed(i)
 new(3000);fn();save(i,'far',1.25,4)
 new(5200);middle(i);save(i,'mid',1,3)
 new(8500);road(i);save(i,'road',1.5,4)
 print(i,flush=True)

import json,math
# hip world angle, knee flexion, ankle and toe, arm, elbow
motion=[
 (-30,24,2,0,35,76),(-27,35,-8,0,30,78),(-21,42,-21,0,21,81),(-12,42,-25,-5,9,86),(-1,36,-18,-14,-4,91),(10,28,-3,-24,-17,96),(20,19,15,-36,-28,101),(24,28,23,-21,-35,105),(24,47,23,-8,-38,108),(19,70,19,0,-37,108),
 (9,92,12,0,-33,105),(-5,110,9,0,-27,102),(-20,119,8,0,-18,99),(-35,119,6,0,-6,95),(-47,110,4,0,8,90),(-55,95,2,0,21,86),(-57,75,0,0,31,81),(-54,54,-2,0,37,78),(-47,35,-1,0,40,75),(-38,23,3,0,39,74)]
frames=[]
for i in range(21):
 u=math.cos(math.pi*(i+2)/10);p=dict(pelvis=[7,5*u,0],spineLower=[3,-5*u,0],spineUpper=[2,-4*u,0],torso=[0,-4*u,0],neck=[-6,4*u,0],head=[-4,4*u,0])
 for side,s in [('right',1),('left',-1)]:
  a,b,c,d,e,f=motion[(i+(0 if s==1 else 10))%20]
  for k,v in dict(Thigh=[a-7,0,1*s],Shin=[b,0,0],Foot=[c,0,0],Toe=[d,0,0],UpperArm=[e-8,0,80*s],Forearm=[0,f*s,0]).items():p[side+k]=v
 frames.append(dict(t=i/30,pose=p,ground=i%10<7,pelvisOffset=[0,{7:-.014,8:-.022,9:-.036}.get(i%10,0),0],hands=dict(left='grip',right='grip'),ease='linear'))
for style in ['ghibli','pen','shinkai','gouache']:
 data=dict(base='bboy-stand',fps=30,duration=20/30,stageOrigin=[0,0,0],look=dict(art=style,wardrobe=dict(look='flow-sprint',colors=dict(top='#df4030',bottom='slate',footwear='chicago')),hair=dict(style='spiky',color='black'),face='cool'),camera=dict(state=dict(p=[-4,0.85,0.1],t=[0,.85,0],f=31)),keyframes=frames)
 json.dump(data,open(style+'.json','w'),indent=1)

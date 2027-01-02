import json,sys
names=sys.argv[1].split(',')
H=0xffffff
kits={'ancienne':{'helmet':0x2f9bff,'helmetAlt':0x14202e},'casquette':{'helmet':0x2f9bff,'helmetAlt':0x14202e},'visiere':{'helmet':0xff6b5a,'helmetAlt':0xfff1d6},'bob':{'helmet':0xd9b88a,'helmetAlt':0x1d2a4a}}
yaws=[(0,4),(45,12),(90,2),(180,14)]
W,Hh=360,360
cells=[]
for r,n in enumerate(names):
    for i,(y,u) in enumerate(yaws):
        cells.append(dict(glb=n,x=i*W,y=r*Hh,w=W,h=Hh,yaw=y,up=u,dist=0.86,dy=0.005,dz=0.02,kit={**kits[n],'lens':0xff8a3c}))
json.dump(cells,open(sys.argv[2],'w'))
print(4*W,len(names)*Hh)

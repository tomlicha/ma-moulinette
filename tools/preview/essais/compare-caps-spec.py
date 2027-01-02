import json,sys
names=sys.argv[1].split(',')
kits={'casquette':{'helmet':0x2f9bff,'helmetAlt':0x14202e},'visiere':{'helmet':0xff6b5a,'helmetAlt':0xfff1d6},'bob':{'helmet':0xd9b88a,'helmetAlt':0x1d2a4a},'sans':{'helmet':0xff6b5a}}
W,H=360,360
rows=[x for n in names for x in (n,n+'-opt')]
cells=[]
for r,n in enumerate(rows):
    for i,(y,u,d) in enumerate([(0,4,0.86),(45,12,0.86),(180,14,0.86),(22,8,0.46)]):
        cells.append(dict(front=n.endswith('-opt'),glb=n,x=i*W,y=r*H,w=W,h=H,yaw=y,up=u,dist=d,dy=0.04 if d<0.5 else 0.005,dz=0.02,kit={**kits[n.split('-')[0]],'lens':0xff8a3c,'sole':0xbfe0f0,'fluoPink':0xff8743,'fluoYellow':0xc2410c,'runFoam':0xffffff}))
json.dump(cells,open(sys.argv[2],'w'))
print(4*W,len(rows)*H)

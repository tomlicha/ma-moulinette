import json,sys
names=sys.argv[1].split(',')
kits={'fusee':{'runUpper':0xff7a6b,'jerseyAlt':0x2a1a22,'fluoYellow':0xff6a13},'celeste':{'runUpper':0xff7a1a,'jerseyAlt':0x15171c,'fluoPink':0xe31e3c}}
base={'runFoam':0xf6f2e8,'sole':0x1a1c20,'liner':0x15161a,'jerseyAlt':0x14202e}
# profil, trois quarts avant, trois quarts arrière, gros plan des lacets
views=[(-90,3,600,0.86,0.012,0),(-38,18,460,0.92,0.012,0),(-140,20,460,0.92,0.012,0),(-35,48,460,0.44,0.06,0.02)]
H=360
rows=[x for n in names for x in (n,n+'-opt')]
cells=[]
for r,n in enumerate(rows):
    x=0
    for (yaw,up,w,d,dy,dz) in views:
        cells.append(dict(front=n.endswith('-opt'),glb=n,x=x,y=r*H,w=w,h=H,yaw=yaw,up=up,dist=d,dy=dy,dz=dz,kit={**base,**kits[n.split('-')[0]]}))
        x+=w
json.dump(cells,open(sys.argv[2],'w'))
print(1980,len(rows)*H)

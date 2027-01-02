import json,sys
names=sys.argv[1].split(',')
kits={'actuelle':{'runUpper':0x2f9bff},'fusee':{'runUpper':0xff7a6b,'jerseyAlt':0x2a1a22,'fluoYellow':0xff6a13},'celeste':{'runUpper':0xff7a1a,'jerseyAlt':0x15171c,'fluoPink':0xe31e3c}}
base={'runFoam':0xf6f2e8,'sole':0x1a1c20,'liner':0x15161a,'jerseyAlt':0x14202e}
# profil, trois quarts avant, trois quarts arrière
views=[(-90,3,0,640),(-38,18,0,480),(-140,20,0,480)]
H=380
cells=[]
for r,n in enumerate(names):
    x=0
    for (yaw,up,_,w) in views:
        cells.append(dict(glb=n,x=x,y=(len(names)-1-r)*H,w=w,h=H,yaw=yaw,up=up,dist=0.86 if w==640 else 0.92,dy=0.012,kit={**base,**kits[n]}))
        x+=w
json.dump(cells,open(sys.argv[2],'w'))

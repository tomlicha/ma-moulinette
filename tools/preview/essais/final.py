import json,sys
kind,out=sys.argv[1],sys.argv[2]
cells=[]
base={'runFoam':0xf6f2e8,'sole':0x1a1c20,'liner':0x15161a,'jerseyAlt':0x14202e}
if kind=='shoes':
    kits={'actuelle':{'runUpper':0x2f9bff},'fusee':{'runUpper':0xff7a6b,'jerseyAlt':0x2a1a22,'fluoYellow':0xff6a13},'celeste':{'runUpper':0xff7a1a,'jerseyAlt':0x15171c,'fluoPink':0xe31e3c}}
    names=list(kits);H=340
    for r,n in enumerate(names):
        x=0
        for yaw,up,w,d in [(-90,3,640,0.86),(-38,18,480,0.92),(-140,20,480,0.92)]:
            cells.append(dict(glb=n,x=x,y=r*H,w=w,h=H,yaw=yaw,up=up,dist=d,dy=0.012,kit={**base,**kits[n]}));x+=w
    print(1600,H*len(names))
else:
    if kind=='caps':
        rows=[('ancienne',0x2f9bff,0x14202e),('casquette-neuf',0x2f9bff,0x14202e),('visiere-neuf',0xff6b5a,0xfff1d6),('bob-neuf',0xd9b88a,0x1d2a4a)]
    else:
        rows=[('sans',0,0),('sans-neuf',0,0),('sans-f',0,0),('sans-f-neuf',0,0)]
    H=380;W=360
    for r,(n,c,a) in enumerate(rows):
        for i,(yaw,up) in enumerate([(0,4),(45,12),(90,4),(180,14),(135,30)]):
            kit={'lens':0xff8a3c}
            if c: kit.update(helmet=c,helmetAlt=a)
            cells.append(dict(glb=n,x=i*W,y=r*H,w=W,h=H,yaw=yaw,up=up,dist=0.86,dy=0.002,kit=kit))
    print(5*W,H*len(rows))
json.dump(cells,open(out,'w'))

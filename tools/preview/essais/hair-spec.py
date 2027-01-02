import json,sys
rows=sys.argv[1].split(',')
W,H=360,380
yaws=[(0,4),(45,12),(90,4),(180,14),(135,35)]
cells=[]
for r,n in enumerate(rows):
    for i,(y,u) in enumerate(yaws):
        cells.append(dict(glb=n,x=i*W,y=(len(rows)-1-r)*H,w=W,h=H,yaw=y,up=u,dist=0.86,dy=0.0,dz=0.0,kit={'lens':0xff8a3c,'helmet':0xff6b5a,'helmetAlt':0xfff1d6}))
json.dump(cells,open(sys.argv[2],'w'))
print(5*W,len(rows)*H)

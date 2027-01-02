import json,sys
logo={'sole':0xbfe0f0,'fluoPink':0xff8743,'fluoYellow':0xc2410c,'runFoam':0xffffff,'lens':0xff8a3c}
rows=[('casquette-neuf',0x2f9bff,0x14202e),('visiere-neuf',0xff6b5a,0xfff1d6),('bob-neuf',0xd9b88a,0x1d2a4a),('casquette-neuf',0x22252c,0xe31e3c)]
W,H=600,520
cells=[]
for r,(n,c,a) in enumerate(rows):
    for i,(yaw,up,d) in enumerate([(0,6,0.6),(35,10,0.6),(-65,8,0.72)]):
        cells.append(dict(glb=n,x=i*W,y=r*H,w=W,h=H,yaw=yaw,up=up,dist=d,dy=0.055,kit={**logo,'helmet':c,'helmetAlt':a}))
json.dump(cells,open(sys.argv[1],'w'))

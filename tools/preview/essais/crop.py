# python3 -I crop.py planche.png rangée_h x y w h sortie.png : la même découpe avant / après, côte à côte et agrandie.
import sys
from PIL import Image
img=Image.open(sys.argv[1]); H,x,y,w,h=map(int,sys.argv[2:7]); n=img.height//H
out=Image.new('RGB',(w*4+12,h*2*(n//2)+12*(n//2-1)),(255,0,255))
for i in range(n):
    c=img.crop((x,i*H+y,x+w,i*H+y+h)).resize((w*2,h*2),Image.LANCZOS)
    out.paste(c,((i%2)*(w*2+12),(i//2)*(h*2+12)))
out.save(sys.argv[7])

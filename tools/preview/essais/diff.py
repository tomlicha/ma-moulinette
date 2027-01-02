# python3 -I diff.py planche.png paires : les rangées vont par deux (avant, après).
import sys
from PIL import Image, ImageChops
import numpy as np
img=np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(int)
pairs=int(sys.argv[2]); H=img.shape[0]//(2*pairs)
for i in range(pairs):
    a=img[2*i*H:(2*i+1)*H].copy(); b=img[(2*i+1)*H:(2*i+2)*H].copy()
    a[:50,:320]=0; b[:50,:320]=0  # les étiquettes
    d=np.abs(a-b).max(axis=2)
    ink=(np.abs(a-a[0,-1]).max(axis=2)>8).sum()
    print(f'paire {i}: pixels changés (>12) {100*(d>12).sum()/ink:.2f} %, nets (>48) {100*(d>48).sum()/ink:.3f} % de l’objet')
    m=a.copy(); m[d>24]=[255,0,255]
    Image.fromarray(m.astype('uint8')).save(sys.argv[1].replace('.png',f'-diff{i}.png'))

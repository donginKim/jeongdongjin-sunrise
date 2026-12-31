import json,math,glob
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
from scipy import ndimage as nd
z=14;n=2**z
xs=[14063,14064,14065];ys=[6336,6337,6338]
M=np.zeros((768,768))
for i,x in enumerate(xs):
  for j,y in enumerate(ys):
    a=np.asarray(Image.open(f't_{x}_{y}.png').convert('RGB')).astype(float)
    M[j*256:j*256+256,i*256:i*256+256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
M=np.clip(M,-8,400)
la0,lo0=37.6890,129.0345
kx=111320*math.cos(math.radians(la0));ky=110990
def px(x,zz): # 미터 -> 타일 픽셀
  lo=lo0+x/kx;la=la0-zz/ky
  return ((lo+180)/360*n-14063)*256, ((1-np.arcsinh(np.tan(np.radians(la)))/math.pi)/2*n-6336)*256
# 격자: x -1100..1300, z -1150..1450, 5m
X0,X1,Z0,Z1,S=-1100,1300,-1150,1450,5
gx=np.arange(X0,X1+1,S);gz=np.arange(Z0,Z1+1,S)
XX,ZZ=np.meshgrid(gx,gz);PX,PY=px(XX,ZZ)
H=nd.map_coordinates(M,[PY,PX],order=3,mode='nearest')
print('grid',H.shape,'min/max',H.min(),H.max(),'px size m',kx*360/n/256)
d=json.load(open('osm.json'))['elements']
xy=lambda p:((p['lon']-lo0)*kx,(la0-p['lat'])*ky)
coast=[[xy(p) for p in e['geometry']] for e in d if e.get('tags',{}).get('natural')=='coastline'][0]
# 바다 = 해안선 동쪽
im=Image.new('L',(len(gx),len(gz)),0);dr=ImageDraw.Draw(im)
pts=[((x-X0)/S,(zz-Z0)/S) for x,zz in coast if -2500<x<3500 and -4000<zz<4300]
print('coast pts',len(pts),pts[0],pts[-1])
dr.polygon(pts+([(9999,pts[-1][1]),(9999,pts[0][1])]),fill=1)
sea=np.asarray(im).astype(bool);print('sea frac',sea.mean())
Image.fromarray(np.uint8(np.clip(H,0,200)/200*255)).save('dem.png')
v=np.stack([np.uint8(np.clip(H,0,150)/150*255)]*3,-1);v[sea]=v[sea]//2+np.array([0,40,110],np.uint8)
o=Image.fromarray(v);q=ImageDraw.Draw(o)
G=lambda P:[((x-X0)/S,(y-Z0)/S) for x,y in P]
for e in d:
  t=e.get('tags',{});g=e.get('geometry')
  if not g: continue
  P=G([xy(p) for p in g])
  if 'building' in t: q.polygon(P,fill=(255,120,60))
  elif t.get('railway')=='rail': q.line(P,fill=(255,255,0))
  elif 'highway' in t: q.line(P,fill=(170,170,170))
  elif t.get('natural')=='beach': q.line(P,fill=(255,220,120))
  elif 'waterway' in t: q.line(P,fill=(0,200,255))
o=o.resize((o.width*2,o.height*2),0);o.save('map.png')
h=lambda x,z:round(float(H[int((z-Z0)/S),int((x-X0)/S)]),1)
for nme,x,zz in (('썬크루즈',830,615),('비치크루즈',700,520),('모래시계',303,215),('역',-160,-265),('해변',-60,-230),('삿갓',500,600)): print(nme,h(x,zz))

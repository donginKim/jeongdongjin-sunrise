# 실제 정동진 자료(OSM, Terrarium 고도)를 게임용 자료로 바꾼다. 단위는 모두 미터.
exec(open('dem.py').read().split("Image.fromarray(np.uint8(np.clip(H,0,200)")[0])
from shapely.geometry import Polygon,LineString,Point,box
from shapely.ops import unary_union
# 해안선까지 거리(육지 +, 바다 -)
dist=nd.distance_transform_edt(~sea)*S-nd.distance_transform_edt(sea)*S
dist=nd.gaussian_filter(dist,.8)
def lines(f):
  out=[]
  for e in d:
    t=e.get('tags',{});g=e.get('geometry')
    if g and f(t):
      l=LineString([xy(p) for p in g]).intersection(box(X0,Z0,X1,Z1))
      for q in getattr(l,'geoms',[l]):
        if not q.is_empty and q.geom_type=='LineString' and q.length>4: out.append((t,q))
  return out
rails=lines(lambda t:t.get('railway')=='rail');roads=lines(lambda t:'highway' in t and t['highway'] not in('bus_stop','steps') and t.get('area')!='yes')
Hl=nd.gaussian_filter(H,1.0)
beach=np.clip(dist*.07,0,3.2)
k=np.clip((dist-6)/34,0,1);k=k*k*(3-2*k)
L=np.where(Hl>18,np.maximum(Hl*np.clip(dist/22,0,1)**.6,beach),beach*(1-k)+np.clip(Hl,2.6,None)*k)
# 철길과 도로를 따라 땅을 고르게 한다
def grade(ls,wid,sm):
  global L
  im=Image.new('L',(len(gx),len(gz)),0);q=ImageDraw.Draw(im)
  for t,l in ls: q.line([((x-X0)/S,(z-Z0)/S) for x,z in l.coords],fill=255,width=wid)
  m=np.asarray(im)/255.;b=nd.gaussian_filter(L*m,sm)/np.maximum(nd.gaussian_filter(m,sm),1e-4)
  w=np.clip(nd.gaussian_filter(m,.9)*1.5,0,1);L=L*(1-w)+np.where(m.any(),b,L)*w
grade(roads,1,1.5);grade(rails,3,5)
F=np.where(dist>0,np.maximum(L,.02),np.clip(dist*.05,-9,0));
F.round(2);out=np.round(F*50).astype('<i2') # 2cm 단위
sd=np.clip(np.round(dist),-127,127).astype('i1')
open('land.bin','wb').write(out.tobytes()+sd.tobytes())
ht=lambda x,z:float(nd.map_coordinates(F,[[(z-Z0)/S],[(x-X0)/S]],order=1)[0])
dd=lambda x,z:float(nd.map_coordinates(dist,[[(z-Z0)/S],[(x-X0)/S]],order=1)[0])
R=lambda P:[round(float(v),1) for p in P for v in p]
B=[]
for e in d:
  t=e.get('tags',{})
  if 'building' not in t: continue
  g=e.get('geometry') or next((m['geometry'] for m in e.get('members',[]) if m.get('role')=='outer'),None)
  if not g: continue
  p=Polygon([xy(q) for q in g]).buffer(0).simplify(.4)
  if p.is_empty or p.geom_type!='Polygon' or not box(X0,Z0,X1,Z1).contains(p): continue
  B.append(dict(n=t.get('name',''),t=t.get('tourism') or t['building'],a=round(p.area),p=R(p.exterior.coords[:-1])))
def tab(ls,keep): return [dict(k=t.get('highway') or t.get('name',''),p=R(l.simplify(.3).coords)) for t,l in ls if keep(t,l)]
plats=[R(Polygon([xy(q) for q in e['geometry']]).exterior.coords[:-1]) for e in d if e.get('tags',{}).get('railway')=='platform' and e.get('geometry')]
pier=[R([xy(q) for q in e['geometry']]) for e in d if e.get('tags',{}).get('man_made')=='breakwater']
json.dump(dict(x0=X0,z0=Z0,s=S,w=len(gx),h=len(gz),b=B,rail=tab(rails,lambda t,l:1),road=tab(roads,lambda t,l:1),plat=plats,pier=pier),open('map.json','w'),ensure_ascii=False,separators=(',',':'))
import os;print('land',os.path.getsize('land.bin'),'map',os.path.getsize('map.json'),'건물',len(B),'철길',len(rails),'도로',len(roads))
for b in sorted(B,key=lambda b:-b['a'])[:14]: print(b['n'],b['t'],b['a'],b['p'][:2])
az=math.radians(118)
for x in range(-230,40,15):
  for z in range(-420,-180,15):
    s=dd(x,z)
    if 8<s<26:
      bad=any(dd(x+math.sin(az)*r,z-math.cos(az)*r)>-3 for r in range(60,1200,20) if x+math.sin(az)*r<X1-5)
      print((x,z),'해안',round(s),'높이',round(ht(x,z),1),'해 방향 막힘' if bad else 'OK',end=' | ')
print()
for n_,x,z in (('썬크루즈',830,615),('비치',700,520),('모래시계',303,215)): print(n_,round(ht(x,z),1))

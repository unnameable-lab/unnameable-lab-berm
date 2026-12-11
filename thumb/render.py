import json, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
S=json.load(open('state.json')); h=np.array(S['h']); h0=np.array(S['h0']); d=np.array(S['d']); s=np.array(S['s'])
W,H=1200,630; SS=2; w,hh=W*SS,H*SS
NC=512; DX=60/NC; XA,XB=3.0,45.5; ppmx=w/(XB-XA); ppmz=150*SS
def Y(z): return 330*SS-(z-0.30)*ppmz
rng=np.random.default_rng(7)
xs=np.arange(w); xw=XA+xs/ppmx; xc=(np.arange(NC)+0.5)*DX
hcol=np.interp(xw,xc,h); h0col=np.interp(xw,xc,h0)
dsm=np.convolve(d,np.ones(7)/7,mode='same'); dcol=np.interp(xw,xc,dsm)
draw=dcol*(1+5*np.maximum(0,1-dcol/0.15))
k=np.hanning(41); k/=k.sum(); draw=np.where(draw>0.3,np.convolve(np.pad(draw,20,mode='edge'),k,mode='valid')*0.5+draw*0.5,draw)
k2=np.hanning(241); k2/=k2.sum(); hsm=np.convolve(np.pad(hcol,120,mode='edge'),k2,mode='valid')
yy=np.arange(hh)[:,None].astype(np.float32)
ysurf=Y(hcol)[None,:]; ywat=Y(hcol+draw)[None,:]
# 背景
g=np.linspace(0,1,hh)[:,None,None]
bg=(np.array([6,8,13])*(1-g)+np.array([12,17,24])*g)*np.ones((hh,w,3))
img=Image.fromarray(bg.astype(np.uint8)).convert('RGBA')
# 桟橋（水と砂の後ろに置く）
pd=ImageDraw.Draw(img)
DT,DB=134*SS,150*SS
def PX(x): return (x-XA)*ppmx
for xp in (9.0,24.0,39.0):
    x0=PX(xp-0.42); x1=PX(xp+0.42)
    pd.rectangle([x0,DB,x1,hh],fill=(150,156,166,255))
    pd.rectangle([x0,DB,x0+(x1-x0)*0.28,hh],fill=(196,201,209,255))
    pd.rectangle([PX(xp-1.1),DB,PX(xp+1.1),DB+9*SS],fill=(172,178,187,255))
pd.rectangle([0,DT,w,DB],fill=(214,218,224,255))
pd.rectangle([0,DB-4*SS,w,DB],fill=(150,156,166,255))
pd.line([0,DT-22*SS,w,DT-22*SS],fill=(178,184,193,255),width=2*SS)
pd.line([0,DT-11*SS,w,DT-11*SS],fill=(150,156,166,255),width=1*SS)
for xr in np.arange(XA,XB,1.5): pd.line([PX(xr),DT-22*SS,PX(xr),DT],fill=(150,156,166,255),width=1*SS)
GX=np.arange(5.0,45.0,5.0)
for xg in GX: pd.rectangle([PX(xg)-5*SS,DB,PX(xg)+5*SS,DB+10*SS],fill=(232,201,138,255))
a=np.array(img).astype(np.float32)[...,:3]
# 水
wet=(draw[None,:]>0.004)
m_w=(yy>=ywat)&(yy<ysurf)&wet
dep=np.clip((yy-ywat)/(170*SS),0,1)
al=(0.66+0.26*dep)[...,None]
wc=np.array([22,104,124],dtype=np.float32)*(1-0.45*dep[...,None])+np.array([8,40,56],dtype=np.float32)*(0.45*dep[...,None])
a=np.where(m_w[...,None],a*(1-al)+wc*al,a)
# 砂：地表に沿った縞（時間の層）
dz=(yy-ysurf)/ppmz
dzs=(yy-Y(hsm)[None,:])/ppmz
lf=np.interp(xs,np.linspace(0,w,24),rng.normal(0,1,24))[None,:]
b=np.maximum(dzs,0)**0.86+0.045*np.sin(xs[None,:]/(170*SS)+dzs*5.0)+0.03*lf
pal=np.array([[236,203,138],[176,128,78],[214,168,104],[112,82,62],[198,172,132],[146,104,66]],dtype=np.float32)
bi=np.floor(b/0.115).astype(int)
col=pal[np.mod(bi,len(pal))]
frac=(b/0.115-np.floor(b/0.115))[...,None]
col=col*(0.90+0.16*frac)
noise=rng.random((hh,w)).astype(np.float32)[...,None]
col=col*(0.80+0.36*noise)
fade=np.exp(-np.clip(dz,0,9)/1.25)[...,None]
col=col*fade+np.array([20,17,15],dtype=np.float32)*(1-fade)
spark=(rng.random((hh,w))<0.004)[...,None]
col=np.where(spark,np.minimum(col*1.55+18,255),col)
m_s=(yy>=ysurf)
a=np.where(m_s[...,None],col,a)
im=Image.fromarray(np.clip(a,0,255).astype(np.uint8)); dr=ImageDraw.Draw(im,'RGBA')
# 水面の線と段波の泡
yw=Y(hcol+draw); ys=Y(hcol)
for x in range(1,w-1):
    if draw[x]<=0.004: continue
    slope=abs(yw[x+1]-yw[x-1])
    t=2*SS if slope<6 else 3*SS
    dr.line([x,yw[x]-t/2,x,yw[x]+t/2],fill=(196,236,242,235))
    if slope>10:
        for _ in range(3):
            fx=x+rng.normal(0,7*SS); fy=yw[x]+abs(rng.normal(0,26*SS)); dr.ellipse([fx-2*SS,fy-2*SS,fx+2*SS,fy+2*SS],fill=(230,246,248,200))
# 巻き上がった砂
for c in range(NC):
    n=int(min(4,s[c]*420+rng.random()*0.8))
    if n<=0 or d[c]<0.012: continue
    for _ in range(n):
        x=((c+rng.random())*DX-XA)*ppmx; z=h[c]+0.012+(rng.random()**2)*min(d[c],0.4)*(1+5*max(0,1-d[c]/0.15))*0.75; y=Y(z); r=SS*1.25
        dr.ellipse([x-r,y-r,x+r,y+r],fill=(250,224,158,235))
# 砂の表面の明るい縁
for x in range(w):
    if draw[x]<=0.004: dr.line([x,ys[x],x,ys[x]+1.5*SS],fill=(250,226,170,210))
for xg in GX:
    xi=int(np.clip(PX(xg),1,w-2)); yt=min(yw[xi],ys[xi]) if draw[xi]>0.004 else ys[xi]
    y=DB+12*SS
    while y<yt-6*SS:
        dr.line([xi,y,xi,min(y+7*SS,yt)],fill=(232,201,138,150),width=1*SS); y+=14*SS
    dr.ellipse([xi-4*SS,yt-4*SS,xi+4*SS,yt+4*SS],fill=(255,236,190,235))
im=im.resize((W,H),Image.LANCZOS); dr=ImageDraw.Draw(im,'RGBA')
ft=ImageFont.truetype('/usr/share/fonts/opentype/inter/InterDisplay-MediumItalic.otf',40)
sm=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',15,index=0)
dr.text((36,18),'Berm',font=ft,fill=(238,240,244,255))
dr.text((38,68),'遡上域の砂 ／ 海岸工学講演会論文より 2009',font=sm,fill=(150,162,178,255))
dr.text((W-36,H-34),'Unnameable Lab',font=sm,fill=(214,200,176,220),anchor='ra')
im.convert('RGB').save('berm_thumb3.png',optimize=True); print(im.size)

// 波なしで潮だけ動かし、潮がつくる流速を見る
const H=require('../src/hydro.js');const {NC,DX,X0}=H;
for(const [tide,src] of [[150,0],[150,1],[300,1],[600,1]]){H.setTide(tide);const zs=H.initBed(),hy=H.makeHydro(1);hy.tsrc=src;const p={a:0,T:8,G:0};let t=0,um=0,ux=0,lag=0;
 for(let i=0;i<60*tide*2;i++){t+=1/60;hy.step(t,zs,p);if(t>tide)for(let c=0;c<NC;c++)if(hy.d[c]>0.03&&Math.abs(hy.u[c])>um){um=Math.abs(hy.u[c]);ux=c*DX;}
  if(Math.abs(t-tide*1.5)<1/120){const lv=H.TAMP;lag=zs[0]+hy.d[0]-lv;}}
 console.log('潮',tide,'秒',src?'一様に上下':'沖から入れる','最大流速',(um*100).toFixed(1),'cm/s (x='+ux.toFixed(0)+')','満潮時の水位ずれ',(lag*100).toFixed(1),'cm');}

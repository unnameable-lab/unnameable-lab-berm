// 事前に満たした場合（早送り45秒）と、沖から運んだ場合（長時間）で、岸沖の波高分布を比べる
const H=require('../src/hydro.js');const {NH}=H;const T=+process.argv[2],a=+process.argv[3],mode=process.argv[4],G=+process.argv[5]||0;
const zs=H.initBed(),hy=H.makeHydro(1);hy.tamp=0;const p={a,T,G,M:+process.argv[6]||0};let t=0;
const xs=[-800,-600,-400,-250,-178,-100,-60,-40,-20,0];
const find=(x)=>{let b=0;for(let j=0;j<NH;j++)if(Math.abs(hy.xc[j]-x)<Math.abs(hy.xc[b]-x))b=j;return b;};
const pts=xs.map(find),acc=pts.map(()=>({n:0,e:0,e2:0}));
let TS;if(mode==='fill'){hy.ff(45,zs,p);TS=0;}else{hy.prefill=0;TS=888/H.groupSpeed(2*Math.PI/T,10)*1.25+60;}
const dur=G>0?240:90;let bad=0;
for(let i=0;i<60*(TS+dur);i++){t+=1/60;hy.step(t,zs,p);if(!isFinite(hy.dH[300]))bad=1;if(t>TS)pts.forEach((j,k)=>{const e=hy.zH[j]+hy.dH[j],A=acc[k];A.n++;A.e+=e;A.e2+=e*e;});}
console.log('T'+T,'H'+a,'G'+G,mode.padEnd(5),bad?'NaN':xs.map((x,k)=>{const A=acc[k],m=A.e/A.n;return x+':'+Math.sqrt(8*(A.e2/A.n-m*m)).toFixed(2);}).join(' '));

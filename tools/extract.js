const fs=require('fs');const h=fs.readFileSync(process.argv[2],'utf8');
const g=id=>h.match(new RegExp('<script type="text/wgsl" id="'+id+'">([\\s\\S]*?)</script>'))[1];
for(const id of ['count','update','grains','columns'])fs.writeFileSync(process.argv[3]+'/'+id+'.wgsl',g('common')+g(id));
fs.writeFileSync(process.argv[3]+'/main.js',h.match(/<script>([\s\S]*?)<\/script>/)[1]);

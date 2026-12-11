#!/bin/bash
# index.html から WGSL と JS を取り出して検査する。WGSL は naga（cargo install naga-cli）があれば検査
set -e
cd "$(dirname "$0")"
T=$(mktemp -d)
node tools/extract.js index.html "$T"
node --check "$T/main.js" && echo "JS ok"
NAGA=$(command -v naga || echo "$HOME/.cargo/bin/naga")
if [ -x "$NAGA" ]; then for f in count update grains columns; do "$NAGA" "$T/$f.wgsl" >/dev/null && echo "WGSL $f ok"; done; else echo "naga がないので WGSL は未検査（cargo install naga-cli）"; fi
node -e '
const H=require("./src/hydro.js");const z=H.initBed(),hy=H.makeHydro(11);const p={a:.5,T:8,G:1,M:1};
let t0=Date.now();hy.ff(40,z,p);let t=0;for(let i=0;i<60*60;i++){t+=1/60;hy.step(t,z,p);}
const ok=isFinite(hy.qH[500])&&isFinite(hy.dH[1000]);console.log("水理 60秒", ok?"ok":"NaN", (Date.now()-t0)+" ms");if(!ok)process.exit(1);'
rm -rf "$T"

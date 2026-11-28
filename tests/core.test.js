require(__dirname+'/../www/nav-core.js'); const C=globalThis.NavCore; const assert=require('assert');
function enc(pts){let o='',pl=0,pg=0;const e=v=>{v=v<0?~(v<<1):v<<1;let s='';while(v>=32){s+=String.fromCharCode((32|(v&31))+63);v>>=5}return s+String.fromCharCode(v+63)};for(const [lng,lat] of pts){const a=Math.round(lat*1e5),b=Math.round(lng*1e5);o+=e(a-pl)+e(b-pg);pl=a;pg=b}return o}
// L字ルート: 東京駅付近 東へ500m → 北へ300m
const p0=[139.7671,35.6812], p1=[139.7671+500/(111320*Math.cos(35.6812*Math.PI/180)),35.6812], p2=[p1[0],35.6812+300/110540];
const pts=[p0,[ (p0[0]+p1[0])/2,p0[1]],p1,[p1[0],(p1[1]+p2[1])/2],p2];
const osrm={geometry:enc(pts),distance:800,duration:192,legs:[{steps:[
 {maneuver:{location:p0,type:'depart',modifier:''},name:'A通り'},
 {maneuver:{location:p1,type:'turn',modifier:'left'},name:'B通り'},
 {maneuver:{location:p2,type:'arrive',modifier:''},name:''}]}]};
const r=C.buildRoute(osrm);
assert(Math.abs(r.total-800)<3, 'total '+r.total);
r.steps.forEach((s,i)=>assert(Math.abs(s.at-[0,500,800][i])<3));
// 200m地点、北へ10mずれ
const q=[p0[0]+200/(111320*Math.cos(35.6812*Math.PI/180)),p0[1]+10/110540];
const pr=C.project(r,q,0); assert(Math.abs(pr.s-200)<2 && Math.abs(pr.off-10)<1, JSON.stringify(pr));
const up=C.upcoming(r,pr.s); assert(up.index===1 && Math.abs(up.dist-300)<2);
assert.strictEqual(C.text(up.step),'左折'); assert.strictEqual(C.voiceDist(up.dist),'300メートル');
const pa=C.pointAt(r,650); assert(Math.abs(pa.bearing-0)<1 || Math.abs(pa.bearing-360)<1);
assert.strictEqual(C.upcoming(r,790).step.type,'arrive');
assert.strictEqual(C.fmtDist(1234),'1.2 km'); assert.strictEqual(C.text({type:'end of road',mod:'right'}),'突き当たりを右へ');
const t=C.tilesForRoute(r.coords,14,400); assert(t.size>=1&&t.size<12, t.size);
assert.deepStrictEqual(C.lngLatToTile(139.7671,35.6812,14),[14552,6451]);
console.log('OK', r.total.toFixed(1), t.size);

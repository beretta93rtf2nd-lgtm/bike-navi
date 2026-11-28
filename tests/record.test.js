require(__dirname+'/../www/nav-core.js'); require(__dirname+'/../www/record-core.js');
const {Recorder,toGPX,fmtDur}=globalThis.RecordCore; const assert=require('assert');
const lat=35.68, kx=111320*Math.cos(lat*Math.PI/180); let t=1e12;
const r=new Recorder(); r.start(t);
// 100秒、秒速5mで東へ → 500m
for(let i=0;i<=100;i++) r.add({lng:139.7+i*5/kx,lat,acc:8,speed:5,t:t+i*1000});
// 30秒停止(ふらつき±2m)
for(let i=1;i<=30;i++) r.add({lng:139.7+500/kx+(i%2?2:-2)/kx,lat,acc:8,speed:0.2,t:t+(100+i)*1000});
let s=r.stats(t+130000); assert(Math.abs(s.dist-500)<6,s.dist); assert(Math.abs(s.moving-100)<2,s.moving); assert(Math.abs(s.avg-5)<0.2);
// GPSの飛び(1秒で1km)は無視
r.add({lng:139.7+1500/kx,lat,acc:8,speed:null,t:t+131000});
s=r.stats(t+131000); assert(s.dist<510 && s.max<6, JSON.stringify(s));
// 一時停止中は記録しない、再開後は別区間
r.pause(); assert(!r.add({lng:139.71,lat,acc:5,speed:5,t:t+140000}));
r.resume(); r.add({lng:139.8,lat,acc:5,speed:5,t:t+150000}); r.add({lng:139.8+10/kx,lat,acc:5,speed:5,t:t+152000});
s=r.stats(t+152000); assert(Math.abs(s.dist-510)<8, s.dist);
const tr=r.toTrack(t+152000); const g=toGPX(tr,'テスト<走行>');
assert((g.match(/<trkseg>/g)||[]).length===2); assert(g.includes('テスト&lt;走行&gt;')); 
// 精度の悪い点は無視
assert(!r.add({lng:139.9,lat,acc:80,speed:5,t:t+160000}));
assert.strictEqual(fmtDur(3725),'1:02:05');
// 保存→復元
const r2=new Recorder(JSON.parse(JSON.stringify(r))); assert.strictEqual(r2.points.length,r.points.length); assert(r2.add({lng:139.8+40/kx,lat,acc:5,speed:5,t:t+170000}));
console.log('OK', s, tr.points.length);

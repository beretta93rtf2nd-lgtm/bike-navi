require(__dirname + '/../www/share-core.js');
const S = globalThis.ShareCore; const assert = require('assert');
// 1) Googleマップの典型的な共有文(名前・住所・短縮URL)
let p = S.parse('麺屋 一番\n〒544-0001 大阪府大阪市生野区新今里1丁目2-3\n★4.1 · ラーメン屋\nhttps://maps.app.goo.gl/AbCdEf123', '');
assert.strictEqual(p.name, '麺屋 一番'); assert.strictEqual(p.address, '大阪府大阪市生野区新今里1丁目2-3');
assert.strictEqual(p.url, 'https://maps.app.goo.gl/AbCdEf123'); assert.strictEqual(p.coords, null);
// 2) URLだけ・件名に店名
p = S.parse('https://maps.app.goo.gl/XyZ', 'セブン-イレブン 生野店'); assert.strictEqual(p.name, 'セブン-イレブン 生野店');
// 3) 転送後のURLから座標(!3d!4d が @ より優先)
assert.deepStrictEqual(S.coordsFromUrl('https://www.google.com/maps/place/X/@34.6600,135.5300,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d34.6612345!4d135.5321234!16s'), { lat: 34.6612345, lng: 135.5321234 });
assert.deepStrictEqual(S.coordsFromUrl('https://www.google.com/maps/@34.65,135.52,15z'), { lat: 34.65, lng: 135.52 });
assert.deepStrictEqual(S.coordsFromUrl('https://maps.google.com/?q=34.70,135.50'), { lat: 34.7, lng: 135.5 });
assert.deepStrictEqual(S.coordsFromUrl('geo:34.7,135.5?q=x'), { lat: 34.7, lng: 135.5 });
// 4) 座標なしの転送後URL:q= から店名と住所
const fin = 'https://www.google.com/maps?q=%E9%BA%BA%E5%B1%8B+%E4%B8%80%E7%95%AA,+%E3%80%92544-0001+%E5%A4%A7%E9%98%AA%E5%BA%9C%E5%A4%A7%E9%98%AA%E5%B8%82%E7%94%9F%E9%87%8E%E5%8C%BA%E6%96%B0%E4%BB%8A%E9%87%8C1-2-3&ftid=0x6000:0x1';
assert.strictEqual(S.coordsFromUrl(fin), null);
assert.strictEqual(S.addressFrom(S.queryFromUrl(fin)), '大阪府大阪市生野区新今里1-2-3');
// 5) 英語表記・「日本、」付き
assert.strictEqual(S.addressFrom('Ramen\n日本、〒530-0001 大阪府大阪市北区梅田1-1'), '大阪府大阪市北区梅田1-1');
// 6) 座標 0,0 や不正値は無視
assert.strictEqual(S.coordsFromUrl('https://x/?q=0.0,0.0'), null);
console.log('OK share');

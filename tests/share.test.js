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
// 7) 新しい形式:座標の無い /maps/place/店名/data=...
const fin2 = 'https://www.google.com/maps/place/%E3%82%BB%E3%83%96%E3%83%B3-%E3%82%A4%E3%83%AC%E3%83%96%E3%83%B3+%E7%94%9F%E9%87%8E%E5%BA%97/data=!4m2!3m1!1s0x6000e0:0x1?utm_source=mstt_1&entry=gps';
assert.strictEqual(S.coordsFromUrl(fin2), null);
assert.strictEqual(S.placeFromUrl(fin2).name, 'セブン-イレブン 生野店');
assert.deepStrictEqual(S.placeFromUrl('https://www.google.com/maps/place/%E9%BA%BA%E5%B1%8B,+%E5%A4%A7%E9%98%AA%E5%BA%9C%E5%A4%A7%E9%98%AA%E5%B8%82%E7%94%9F%E9%87%8E%E5%8C%BA1-2/'), { name: '麺屋', address: '大阪府大阪市生野区1-2' });
// 8) ページの中身から座標と店名
assert.deepStrictEqual(S.coordsFromHtml('<meta content="https://maps.google.com/maps/api/staticmap?center=34.6612%2C135.5321&amp;zoom=17" itemprop="image">'), { lat: 34.6612, lng: 135.5321 });
assert.deepStrictEqual(S.coordsFromHtml('x markers=34.66%2C135.53&y'), { lat: 34.66, lng: 135.53 });
assert.deepStrictEqual(S.coordsFromHtml('window.APP_INITIALIZATION_STATE=[[[3297.1,135.5321,34.6612],[0,0,0]'), { lat: 34.6612, lng: 135.5321 });
assert.strictEqual(S.coordsFromHtml('<html>nothing</html>'), null);
assert.strictEqual(S.titleFromHtml('<meta content="麺屋 一番 · 〒544-0001 大阪府..." property="og:title">'), '麺屋 一番');
console.log('OK share-page');
// 9) 実機で届いた形:/maps/place/〒544-0005 大阪府…中川２丁目８−１４/(全角数字・全角マイナス)
const real = 'https://www.google.com/maps/place/%E3%80%92544-0005+%E5%A4%A7%E9%98%AA%E5%BA%9C%E5%A4%A7%E9%98%AA%E5%B8%82%E7%94%9F%E9%87%8E%E5%8C%BA%E4%B8%AD%E5%B7%9D%EF%BC%92%E4%B8%81%E7%9B%AE%EF%BC%98%E2%88%92%EF%BC%91%EF%BC%94/data=!4m2!3m1!1s0x6000:0x1';
assert.deepStrictEqual(S.placeFromUrl(real), { name: '', address: '大阪府大阪市生野区中川2丁目8-14' });
assert.strictEqual(S.normalize('中川２丁目８−１４'), '中川2丁目8-14');
// 10) 表記ゆれのある埋め込み座標
assert.deepStrictEqual(S.coordsFromHtml('center%3D34.6612%252C135.5321'), { lat: 34.6612, lng: 135.5321 });
assert.deepStrictEqual(S.coordsFromHtml('foo [null,null,34.661234,135.532145] bar'), { lat: 34.661234, lng: 135.532145 });
console.log('OK share-real');

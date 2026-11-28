// Android で動くための前提をチェック(Capacitor 本体を app.js より前に読み込むこと 等)
const fs = require('fs'); const assert = require('assert');
const html = fs.readFileSync(__dirname + '/../www/index.html', 'utf8');
const order = ['lib/capacitor.js', 'lib/maplibre-gl.js', 'nav-core.js', 'record-core.js', 'share-core.js', 'app.js'].map((f) => html.indexOf('src="' + f + '"'));
order.forEach((i, k) => assert(i > 0, 'script missing: #' + k));
assert(order.every((v, i) => i === 0 || v > order[i - 1]), 'script order wrong');
for (const f of ['lib/capacitor.js', 'lib/maplibre-gl.js', 'lib/maplibre-gl.css']) assert(fs.existsSync(__dirname + '/../www/' + f), f + ' missing');
assert(/registerPlugin/.test(fs.readFileSync(__dirname + '/../www/lib/capacitor.js', 'utf8')));
console.log('OK structure');

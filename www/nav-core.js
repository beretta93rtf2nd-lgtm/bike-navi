/* 自転車ナビ:通信を伴わない中核ロジック(座標は [経度, 緯度]) */
(function (root) {
  'use strict';
  const R = 6371008.8;
  const rad = Math.PI / 180;

  function dist(a, b) {
    const dLat = (b[1] - a[1]) * rad;
    const dLng = (b[0] - a[0]) * rad;
    const s = Math.sin(dLat / 2) ** 2 +
      Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function bearing(a, b) {
    const y = Math.sin((b[0] - a[0]) * rad) * Math.cos(b[1] * rad);
    const x = Math.cos(a[1] * rad) * Math.sin(b[1] * rad) -
      Math.sin(a[1] * rad) * Math.cos(b[1] * rad) * Math.cos((b[0] - a[0]) * rad);
    return (Math.atan2(y, x) / rad + 360) % 360;
  }

  function lerpAngle(a, b, t) {
    const d = ((b - a + 540) % 360) - 180;
    return (a + d * t + 360) % 360;
  }

  // Google polyline(OSRM の geometries=polyline)。GeoJSON より軽い
  function decode(str, precision) {
    const f = Math.pow(10, precision || 5);
    const out = [];
    let i = 0, lat = 0, lng = 0;
    while (i < str.length) {
      for (let k = 0; k < 2; k++) {
        let shift = 0, res = 0, b;
        do {
          b = str.charCodeAt(i++) - 63;
          res |= (b & 31) << shift;
          shift += 5;
        } while (b >= 32);
        const d = (res & 1) ? ~(res >> 1) : (res >> 1);
        if (k === 0) lat += d; else lng += d;
      }
      out.push([lng / f, lat / f]);
    }
    return out;
  }

  function buildRoute(r) {
    const coords = decode(r.geometry);
    const cum = [0];
    for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + dist(coords[i - 1], coords[i]));
    const steps = [];
    let j = 0;
    for (const leg of r.legs || []) {
      for (const st of leg.steps || []) {
        const loc = st.maneuver.location;
        let best = j, bd = Infinity;
        for (let i = j; i < coords.length; i++) {
          const d = dist(coords[i], loc);
          if (d < bd) { bd = d; best = i; }
          if (d < 1) break;
          if (bd < 30 && d > bd + 200) break;
        }
        j = best;
        steps.push({
          at: cum[best], type: st.maneuver.type, mod: st.maneuver.modifier || '',
          name: st.name || '', exit: st.maneuver.exit || 0, loc: loc,
        });
      }
    }
    return {
      coords: coords, cum: cum, total: cum[cum.length - 1] || 0,
      distance: r.distance, duration: r.duration, steps: steps,
    };
  }

  // 現在地をルート上に投影。hint 付近から探して計算量を抑える
  function project(route, p, hint) {
    const coords = route.coords, cum = route.cum, n = coords.length;
    if (n < 2) return { idx: 0, t: 0, off: n ? dist(coords[0], p) : Infinity, s: 0 };
    const kx = Math.cos(p[1] * rad) * 111320, ky = 110540;
    function scan(a, b) {
      let best = { off: Infinity };
      for (let i = Math.max(0, a); i < Math.min(n - 1, b); i++) {
        const ax = (coords[i][0] - p[0]) * kx, ay = (coords[i][1] - p[1]) * ky;
        const bx = (coords[i + 1][0] - p[0]) * kx, by = (coords[i + 1][1] - p[1]) * ky;
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        let t = L2 ? -(ax * dx + ay * dy) / L2 : 0;
        t = Math.max(0, Math.min(1, t));
        const off = Math.hypot(ax + t * dx, ay + t * dy);
        if (off < best.off) best = { idx: i, t: t, off: off, s: cum[i] + t * (cum[i + 1] - cum[i]) };
      }
      return best;
    }
    const h = hint || 0;
    let b = scan(h - 10, h + 80);
    if (b.off > 50) {
      const g = scan(0, n);
      if (g.off < b.off) b = g;
    }
    return b;
  }

  function pointAt(route, s) {
    const c = route.coords, cum = route.cum;
    if (s <= 0) return { p: c[0], bearing: bearing(c[0], c[1] || c[0]) };
    if (s >= route.total) { const L = c.length - 1; return { p: c[L], bearing: bearing(c[Math.max(0, L - 1)], c[L]) }; }
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const seg = cum[hi] - cum[lo] || 1, t = (s - cum[lo]) / seg;
    const a = c[lo], b = c[hi];
    return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], bearing: bearing(a, b) };
  }

  function upcoming(route, s) {
    const st = route.steps;
    for (let k = 1; k < st.length; k++) {
      if (st[k].at > s + 3) return { index: k, step: st[k], dist: st[k].at - s };
    }
    const last = st[st.length - 1] || { type: 'arrive', mod: '', name: '', at: route.total };
    return { index: st.length - 1, step: last, dist: Math.max(0, route.total - s) };
  }

  const DIR = {
    left: '左折', right: '右折', 'slight left': '左斜め方向', 'slight right': '右斜め方向',
    'sharp left': '大きく左折', 'sharp right': '大きく右折', straight: '直進', uturn: 'Uターン',
  };
  const ANGLE = {
    left: -90, right: 90, 'slight left': -45, 'slight right': 45,
    'sharp left': -135, 'sharp right': 135, straight: 0, uturn: 180,
  };

  function text(st) {
    const m = st.mod || '';
    const d = DIR[m] || '';
    const side = m.indexOf('left') >= 0 ? '左' : m.indexOf('right') >= 0 ? '右' : '';
    switch (st.type) {
      case 'arrive': return '目的地に到着';
      case 'depart': return '出発';
      case 'roundabout': case 'rotary': return st.exit ? 'ロータリーで' + st.exit + '番目の出口へ' : 'ロータリーに入る';
      case 'roundabout turn': return d || 'ロータリーを通過';
      case 'exit roundabout': case 'exit rotary': return 'ロータリーを出る';
      case 'fork': return side ? '分岐を' + side + '方向へ' : '分岐を直進';
      case 'end of road': return side ? '突き当たりを' + side + 'へ' : '突き当たり';
      case 'merge': return side ? side + '側に合流' : '合流';
      case 'new name': case 'continue': return (m === 'straight' || !d) ? '道なりに直進' : d;
      default: return d || '直進';
    }
  }

  function angle(st) {
    if (st.type === 'arrive') return null;
    return ANGLE[st.mod] != null ? ANGLE[st.mod] : 0;
  }

  function fmtDist(m) {
    if (m < 1000) return Math.max(0, Math.round(m / 10) * 10) + ' m';
    return (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';
  }

  function voiceDist(m) {
    if (m < 1000) return Math.max(50, Math.round(m / 50) * 50) + 'メートル';
    return (Math.round(m / 100) / 10) + 'キロ';
  }

  function lngLatToTile(lng, lat, z) {
    const n = Math.pow(2, z);
    const x = Math.floor((lng + 180) / 360 * n);
    const lr = Math.max(-85.0511, Math.min(85.0511, lat)) * rad;
    const y = Math.floor((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n);
    return [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))];
  }

  // ルート沿い(左右 pad メートル)をカバーするタイル一覧 "z/x/y"
  function tilesForRoute(coords, z, pad) {
    const set = new Set();
    const pts = [];
    for (let i = 0; i < coords.length; i++) {
      pts.push(coords[i]);
      if (i + 1 < coords.length) {
        const d = dist(coords[i], coords[i + 1]);
        const k = Math.floor(d / 150);
        for (let j = 1; j <= k; j++) {
          const t = j / (k + 1);
          pts.push([coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t, coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t]);
        }
      }
    }
    for (const p of pts) {
      const dLat = pad / 110540, dLng = pad / (111320 * Math.cos(p[1] * rad));
      const a = lngLatToTile(p[0] - dLng, p[1] + dLat, z);
      const b = lngLatToTile(p[0] + dLng, p[1] - dLat, z);
      for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) set.add(z + '/' + x + '/' + y);
    }
    return set;
  }

  root.NavCore = {
    dist, bearing, lerpAngle, decode, buildRoute, project, pointAt, upcoming,
    text, angle, fmtDist, voiceDist, lngLatToTile, tilesForRoute,
  };
})(typeof window !== 'undefined' ? window : globalThis);

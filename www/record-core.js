/* 走行記録:距離・走行時間・最高速度の計算と GPX 生成(通信なし) */
(function (root) {
  'use strict';
  const C = root.NavCore;
  const MOVING = 3 / 3.6;   // 時速3km未満は「停止中」として走行時間に含めない
  const MAX_V = 20;         // 秒速20m(時速72km)超はGPSの飛びとみなす
  const MAX_GAP = 10;       // 10秒以上データが途切れた区間は走行時間に含めない

  function Recorder(saved) {
    this.reset();
    if (saved) Object.assign(this, saved);
  }
  Recorder.prototype.reset = function () {
    this.state = 'idle'; this.startAt = 0; this.points = []; this.seg = 0;
    this.dist = 0; this.moving = 0; this.max = 0; this.lastFix = null; this.lastPt = null;
  };
  Recorder.prototype.start = function (now) {
    this.reset(); this.state = 'rec'; this.startAt = now;
  };
  Recorder.prototype.pause = function () {
    if (this.state !== 'rec') return;
    this.state = 'paused'; this.lastFix = null; this.lastPt = null; this.seg++;
  };
  Recorder.prototype.resume = function () { if (this.state === 'paused') this.state = 'rec'; };

  // f: {lng, lat, acc, speed, t}。軌跡に点を追加したら true
  Recorder.prototype.add = function (f) {
    if (this.state !== 'rec' || !(f.acc <= 35)) return false;
    const p = [f.lng, f.lat];
    if (this.lastFix) {
      const dt = (f.t - this.lastFix.t) / 1000;
      if (dt <= 0) return false;
      let v = (f.speed != null && !isNaN(f.speed)) ? f.speed : C.dist(this.lastFix.p, p) / dt;
      if (v < MAX_V) {
        if (dt <= MAX_GAP && v >= MOVING) this.moving += dt;
        if (v > this.max) this.max = v;
      }
    }
    this.lastFix = { p: p, t: f.t };
    if (this.lastPt) {
      const d = C.dist(this.lastPt.p, p);
      if (d < Math.max(5, f.acc * 0.5)) return false; // 停止中のGPSのふらつきを距離に入れない
      const dt = (f.t - this.lastPt.t) / 1000;
      if (dt > 0 && d / dt < MAX_V) this.dist += d;
    }
    this.lastPt = { p: p, t: f.t };
    this.points.push([+f.lng.toFixed(6), +f.lat.toFixed(6), f.t, this.seg]);
    return true;
  };
  Recorder.prototype.stats = function (now) {
    return {
      dist: this.dist, moving: this.moving, max: this.max,
      avg: this.moving > 0 ? this.dist / this.moving : 0,
      elapsed: this.startAt ? (now - this.startAt) / 1000 : 0,
    };
  };
  Recorder.prototype.toTrack = function (now) {
    const s = this.stats(now);
    return {
      id: String(this.startAt), start: this.startAt, end: now,
      dist: s.dist, moving: s.moving, max: s.max, avg: s.avg, points: this.points.slice(),
    };
  };

  function esc(s) { return String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c])); }

  function toGPX(track, name) {
    const segs = [];
    for (const p of track.points) {
      if (!segs.length || segs[segs.length - 1].seg !== p[3]) segs.push({ seg: p[3], pts: [] });
      segs[segs.length - 1].pts.push(p);
    }
    const body = segs.map((s) => '    <trkseg>\n' + s.pts.map((p) =>
      '      <trkpt lat="' + p[1] + '" lon="' + p[0] + '"><time>' + new Date(p[2]).toISOString() + '</time></trkpt>').join('\n') +
      '\n    </trkseg>').join('\n');
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<gpx version="1.1" creator="自転車ナビ" xmlns="http://www.topografix.com/GPX/1/1">\n' +
      '  <metadata><time>' + new Date(track.start).toISOString() + '</time></metadata>\n' +
      '  <trk>\n    <name>' + esc(name) + '</name>\n    <type>cycling</type>\n' + body + '\n  </trk>\n</gpx>\n';
  }

  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  root.RecordCore = { Recorder: Recorder, toGPX: toGPX, fmtDur: fmtDur };
})(typeof window !== 'undefined' ? window : globalThis);

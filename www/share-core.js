/* Googleマップなどから「共有」された文章を読み取る(通信なしの部分) */
(function (root) {
  'use strict';

  function num(a, b) {
    const lat = parseFloat(a), lng = parseFloat(b);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
    return { lat: lat, lng: lng };
  }

  function extractUrl(text) {
    const m = String(text || '').match(/(https?:\/\/[^\s<>"']+|geo:[^\s<>"']+)/);
    return m ? m[1].replace(/[)\]、。]+$/, '') : null;
  }

  function safeDecode(s) {
    try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch (e) { return String(s); }
  }

  // URL に含まれる座標(場所そのものの座標 !3d!4d を最優先)
  function coordsFromUrl(url) {
    if (!url) return null;
    const u = safeDecode(url);
    let m = u.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (m) return num(m[1], m[2]);
    m = u.match(/^geo:(-?\d+\.?\d*),(-?\d+\.?\d*)/);
    if (m) { const c = num(m[1], m[2]); if (c) return c; }
    m = u.match(/[?&](?:q|ll|query|destination|daddr|center)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
    if (m) return num(m[1], m[2]);
    m = u.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (m) return num(m[1], m[2]);
    return null;
  }

  // URL の q= / query= の文字列(「店名, 住所」の形が多い)
  function queryFromUrl(url) {
    if (!url) return '';
    const m = String(url).match(/[?&](?:q|query)=([^&#]+)/);
    return m ? safeDecode(m[1]).trim() : '';
  }

  const PREF = /(北海道|東京都|京都府|大阪府|.{2,3}県)/;

  function cleanAddress(s) {
    return String(s).replace(/^日本[、,]\s*/, '').replace(/〒?\s*\d{3}-?\d{4}\s*/, '').trim();
  }

  // 文章の中から住所らしい部分を探す
  function addressFrom(text) {
    const parts = String(text || '').split(/\r?\n|,\s*|、(?=〒|日本)/).map((x) => x.trim()).filter(Boolean);
    for (const p of parts) {
      if (/^https?:|^geo:/.test(p)) continue;
      if (/〒\s*\d{3}-?\d{4}/.test(p) || (PREF.test(p) && /[市区町村郡]/.test(p))) {
        const a = cleanAddress(p);
        if (a.length >= 4) return a;
      }
    }
    return '';
  }

  // 店名:件名があればそれ、無ければ最初の「URL・住所・評価」以外の行
  function nameFrom(text, subject) {
    if (subject && String(subject).trim() && !/^https?:/.test(subject)) return String(subject).trim().slice(0, 60);
    const lines = String(text || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    for (const l of lines) {
      if (/^https?:|^geo:/.test(l)) continue;
      if (/〒\s*\d{3}|★|^\d(\.\d)?\s*[(（]/.test(l)) continue;
      if (PREF.test(l) && /[市区町村郡].*\d/.test(l)) continue;
      return l.replace(/https?:\/\/\S+/g, '').trim().slice(0, 60);
    }
    return '';
  }

  function parse(text, subject) {
    const url = extractUrl(text);
    const q = queryFromUrl(url);
    return {
      url: url,
      name: nameFrom(text, subject) || (q ? q.split(/,\s*/)[0] : '') || '共有された場所',
      address: addressFrom(text) || addressFrom(q),
      coords: coordsFromUrl(url) || coordsFromUrl(text),
    };
  }

  root.ShareCore = { extractUrl, coordsFromUrl, queryFromUrl, addressFrom, nameFrom, parse };
})(typeof window !== 'undefined' ? window : globalThis);

// Small helpers: building elements, number formats (Turkish style), flags.

export function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    n.append(k instanceof Node ? k : String(k));
  }
  return n;
}

// An inline icon from a path list (24x24, stroked).
export function icon(paths, size = 18) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

export const ICONS = {
  overview: ['M4 13h6V4H4z', 'M14 20h6v-9h-6z', 'M4 20h6v-3H4z', 'M14 8h6V4h-6z'],
  live: ['M3 12h4l3-8 4 16 3-8h4'],
  retention: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 5v6h-6'],
  levels: ['M12 3 3 8l9 5 9-5z', 'M3 13l9 5 9-5', 'M3 18l9 5 9-5'],
  players: ['M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20', 'M9.5 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M21 20v-1.5a4 4 0 0 0-3-3.9', 'M15.5 3.6a3.5 3.5 0 0 1 0 6.8'],
  config: ['M4 6h10', 'M18 6h2', 'M16 4v4', 'M4 12h4', 'M12 12h8', 'M10 10v4', 'M4 18h12', 'M20 18h0', 'M18 16v4'],
  out: ['M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3', 'M10 17l-5-5 5-5', 'M5 12h11'],
  back: ['M15 18l-6-6 6-6'],
  warn: ['M12 4 2.5 20h19z', 'M12 10v4', 'M12 17.5v.01'],
};

const nf = (o) => new Intl.NumberFormat('tr-TR', o);
const INT = nf({ maximumFractionDigits: 0 });

const isNum = (v) => v != null && v !== '' && isFinite(Number(v));

export const fmt = {
  int: (v) => (isNum(v) ? INT.format(Number(v)) : '—'),
  num: (v, d = 2) => (isNum(v) ? nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(v)) : '—'),
  pct: (v, d = 1) => (isNum(v) ? '%' + nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(v) * 100) : '—'),
  usd: (v, d = 2) => (isNum(v) ? '$' + nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(v)) : '—'),
  dur(s) {
    if (!isNum(s)) return '—';
    s = Math.round(Number(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    if (h) return `${h}sa ${m}dk`;
    if (m) return `${m}dk ${String(sec).padStart(2, '0')}sn`;
    return `${sec}sn`;
  },
  // A UTC day ('2026-12-12') as "12 Ara".
  day: (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
  dateTime: (t) => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
  full: (t) => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  clock: (t) =>new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  platform: (p) => ({ ios: 'iOS', android: 'Android', editor: 'Editör', osx: 'Mac' })[String(p || '').toLowerCase()] || p || '—',
  ago(t) {
    const s = (Date.now() - new Date(t).getTime()) / 1000;
    if (s < 60) return 'az önce';
    if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
    if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
    return `${Math.floor(s / 86400)} gün önce`;
  },
};

export const ratio = (a, b) => (isNum(a) && isNum(b) && Number(b) !== 0 ? Number(a) / Number(b) : null);

export function flag(cc) {
  if (!cc || !/^[A-Za-z]{2}$/.test(cc)) return '';
  return String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export const shortId = (id) => (id && id.length > 10 ? id.slice(0, 8) + '…' : id || '—');

// Params as "level 8 · wave 4 · seconds 112".
export function params(p) {
  if (!p || typeof p !== 'object') return '';
  return Object.entries(p)
    .filter(([, v]) => v !== '' && v != null)
    .map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`)
    .join(' · ');
}

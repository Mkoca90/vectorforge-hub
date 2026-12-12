// VectorForge Hub panel: sign-in, the frame (games, menu, filters) and the page router (#/overview, #/levels...).
import { sb } from './db.js';
import { el, icon, ICONS } from './ui.js';
import { destroyCharts } from './charts.js';
import { pages, NAV } from './pages.js';

const RANGES = [[1, 'Bugün'], [7, '7 gün'], [14, '14 gün'], [30, '30 gün'], [90, '90 gün']];
const ENVS = [['prod', 'Gerçek'], ['sandbox', 'Test'], ['all', 'Tümü']];

const state = {
  session: null,
  games: null,
  game: localStorage.getItem('hub.game'),
  env: localStorage.getItem('hub.env') || 'prod',
  range: Number(localStorage.getItem('hub.range')) || 7,
  playerQuery: '',
};

let renderSeq = 0;
let timers = [];

function stopTimers() {
  timers.forEach(clearInterval);
  timers = [];
}

function utcDay(offset = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

async function boot() {
  const { data } = await sb.auth.getSession();
  state.session = data.session;
  sb.auth.onAuthStateChange((event, session) => {
    const was = !!state.session;
    state.session = session;
    if (!session) state.games = null;
    if (was !== !!session) route();
  });
  window.addEventListener('hashchange', route);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', route);
  route();
}

async function loadGames() {
  const { data, error } = await sb.from('games').select('*').order('created_at');
  if (error) throw error;
  state.games = data || [];
  if (!state.games.some((g) => g.id === state.game)) state.game = state.games[0]?.id || null;
}

async function route() {
  const app = document.getElementById('app');
  stopTimers();
  destroyCharts();
  if (!state.session) return renderLogin(app);
  try {
    if (!state.games) await loadGames();
  } catch (e) {
    return renderProblem(app, 'Oyun listesi alınamadı: ' + (e.message || e));
  }
  if (!state.games.length) return renderProblem(app, 'Bu hesabın panel yetkisi yok. Yetkili bir hesapla giriş yap.');

  const [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  const key = pages[name] ? name : 'overview';
  const page = pages[key];
  const seq = ++renderSeq;
  const main = el('div', { class: 'page-body' }, el('div', { class: 'loading' }, 'Yükleniyor…'));
  app.replaceChildren(shell(key, page, main));

  const ctx = {
    game: state.game,
    gameInfo: state.games.find((g) => g.id === state.game),
    env: state.env,
    range: state.range,
    from: utcDay(-(state.range - 1)),
    to: utcDay(0),
    arg: arg ? decodeURIComponent(arg) : null,
    alive: () => seq === renderSeq,
    every: (ms, fn) => timers.push(setInterval(() => (seq === renderSeq ? fn() : null), ms)),
    rerender: route,
    state,
  };
  try {
    const body = el('div', { class: 'page-inner' });
    await page.render(body, ctx);
    if (ctx.alive()) main.replaceChildren(body);
  } catch (e) {
    console.error(e);
    if (ctx.alive()) main.replaceChildren(el('div', { class: 'problem' }, icon(ICONS.warn), ' Veri alınamadı: ', e.message || String(e)));
  }
}

function shell(key, page, main) {
  const g = state.games.find((x) => x.id === state.game);
  const side = el('aside', { class: 'side' },
    el('a', { class: 'brand', href: '#/overview' },
      brandMark(),
      el('span', {}, 'VectorForge', el('b', {}, ' Hub'))),
    el('div', { class: 'side-title' }, 'Oyunlar'),
    el('div', { class: 'games' }, state.games.map((x) =>
      el('button', {
        class: 'game' + (x.id === state.game ? ' on' : ''),
        onclick: () => {
          state.game = x.id;
          localStorage.setItem('hub.game', x.id);
          state.playerQuery = '';
          if (location.hash.startsWith('#/player/')) location.hash = '#/players';
          else route();
        },
      }, gameIcon(x), el('span', {}, x.name)))),
    el('div', { class: 'side-title' }, 'Panel'),
    el('nav', { class: 'nav' }, NAV.map(([k, label]) =>
      el('a', { href: `#/${k}`, class: k === key || (key === 'player' && k === 'players') ? 'on' : null }, icon(ICONS[k]), label))),
    el('div', { class: 'side-foot' },
      el('div', { class: 'who', title: state.session.user.email }, state.session.user.email),
      el('button', { class: 'link', onclick: () => sb.auth.signOut() }, icon(ICONS.out, 16), 'Çıkış')));

  const filters = el('div', { class: 'filters' },
    page.env === false ? null : seg(ENVS, state.env, (v) => {
      state.env = v;
      localStorage.setItem('hub.env', v);
      route();
    }, 'Veri'),
    page.range ? seg(RANGES, state.range, (v) => {
      state.range = v;
      localStorage.setItem('hub.range', String(v));
      route();
    }, 'Aralık') : null);

  const head = el('header', { class: 'top' },
    el('div', {},
      el('div', { class: 'crumb' }, g ? g.name : ''),
      el('h1', {}, page.title),
      page.sub ? el('p', { class: 'sub' }, page.sub) : null),
    filters);

  return el('div', { class: 'shell' }, side, el('main', { class: 'main' }, head, main));
}

function seg(options, current, pick, label) {
  return el('div', { class: 'seg', role: 'group', 'aria-label': label },
    options.map(([v, text]) => el('button', { class: v === current ? 'on' : null, 'aria-pressed': v === current ? 'true' : 'false', onclick: () => pick(v) }, text)));
}

export function gameIcon(g) {
  if (g.icon_url) return el('img', { class: 'gicon', src: g.icon_url, alt: '' });
  return el('span', { class: 'gicon letter' }, (g.name || '?').slice(0, 1));
}

// The V mark: the letter follows the text color (light and dark), its cut-off tip stays ember.
function brandMark() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '-6 -6 116 115');
  svg.setAttribute('class', 'mark');
  svg.setAttribute('aria-hidden', 'true');
  for (const [d, fill] of [['M0 0L25.76 0L52 51.97L78.24 0L104 0L68.66 70L35.34 70Z', 'currentColor'], ['M38.37 76L65.63 76L52 103Z', '#FF5A1F']]) {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    p.setAttribute('fill', fill);
    svg.append(p);
  }
  return svg;
}

// The stacked VECTOR / FORGE logo, dark letters on light, light letters on dark.
function stackedLogo() {
  return el('picture', { class: 'login-logo' },
    el('source', { srcset: 'img/logo-ink-light.svg', media: '(prefers-color-scheme: dark)' }),
    el('img', { src: 'img/logo-ink-dark.svg', alt: 'VectorForge' }));
}

function renderLogin(app, message) {
  const email = el('input', { type: 'email', name: 'email', autocomplete: 'username', required: true, placeholder: 'E-posta' });
  const pass = el('input', { type: 'password', name: 'password', autocomplete: 'current-password', required: true, placeholder: 'Şifre' });
  const msg = el('p', { class: 'msg' }, message || '');
  const btn = el('button', { class: 'btn', type: 'submit' }, 'Giriş yap');
  const form = el('form', {
    class: 'login-card',
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      msg.textContent = '';
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
      btn.disabled = false;
      if (error) msg.textContent = error.message === 'Invalid login credentials' ? 'E-posta ya da şifre yanlış.' : error.message;
    },
  },
  stackedLogo(),
  el('h1', {}, 'Stüdyo paneli'),
  el('p', { class: 'sub' }, 'Yetkili hesapla giriş yap.'),
  email, pass, btn, msg);
  app.replaceChildren(el('div', { class: 'login' }, form));
  email.focus();
}

function renderProblem(app, text) {
  app.replaceChildren(el('div', { class: 'login' },
    el('div', { class: 'login-card' },
      stackedLogo(),
      el('p', {}, text),
      el('button', { class: 'btn ghost', onclick: () => sb.auth.signOut() }, 'Çıkış yap'))));
}

boot();

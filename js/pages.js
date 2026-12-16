// The panel's pages. Each one: { title, sub, range (uses the date range), env (false: no Real/Test switch), render }.
import { sb, rpc, envList } from './db.js';
import { el, fmt, ratio, flag, shortId, params, icon, ICONS } from './ui.js';
import { line, bars } from './charts.js';

export const NAV = [
  ['overview', 'Özet'],
  ['live', 'Canlı'],
  ['retention', 'Tutunma'],
  ['levels', 'Leveller'],
  ['players', 'Oyuncular'],
  ['config', 'Uzaktan ayar'],
];

const args = (c) => ({ p_game: c.game, p_env: c.env, p_from: c.from, p_to: c.to });

// ---------------------------------------------------------------------------------------------------------
// Building blocks

function tile(k, v, s) {
  return el('div', { class: 'tile' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v), s ? el('div', { class: 's' }, s) : null);
}

function group(title, tiles) {
  return el('section', { class: 'group' }, el('div', { class: 'group-title' }, title), el('div', { class: 'tiles' }, tiles));
}

function card(title, note, ...body) {
  return el('section', { class: 'card' },
    el('div', { class: 'card-head' }, el('h2', {}, title), note ? el('p', { class: 'note' }, note) : null),
    body);
}

function chartBox(label) {
  const canvas = el('canvas', { role: 'img', 'aria-label': label });
  return [el('div', { class: 'chart' }, canvas), canvas];
}

// cols: [{ h, f(row) -> text/node, cls, tip }]; rows may carry _click and _cls.
function table(cols, rows, o = {}) {
  return el('div', { class: 'scroll' + (o.tall ? ' tall' : '') },
    el('table', { class: 'data' },
      el('thead', {}, el('tr', {}, cols.map((c) => el('th', { class: c.cls || null, title: c.tip || null }, c.h)))),
      el('tbody', {}, rows.map((r) =>
        el('tr', { class: [r._cls, r._click ? 'click' : null].filter(Boolean).join(' ') || null, onclick: r._click || null },
          cols.map((c) => el('td', { class: c.cls || null }, c.f(r))))))));
}

function empty(text) {
  return el('div', { class: 'empty' }, text);
}

function noData(c) {
  const real = c.env === 'prod';
  return empty(real
    ? 'Bu aralıkta gerçek oyuncu verisi yok. Oyun mağazaya çıkınca burası dolacak. Testleri görmek için üstten "Test"i seç.'
    : 'Bu aralıkta veri yok.');
}

// ---------------------------------------------------------------------------------------------------------
// Özet

const overview = {
  title: 'Özet',
  sub: 'Oyun bugün sağlıklı mı? Oyuncu, tutunma, oynanış ve para tek bakışta.',
  range: true,
  async render(main, c) {
    const [s, days] = await Promise.all([rpc('hub_summary', args(c)), rpc('hub_daily', args(c))]);
    if (!c.alive()) return;
    if (!s.events && !s.users) {
      main.append(noData(c));
      return;
    }
    const r = s.retention;
    const rv = (x) => (x.n ? fmt.pct(x.r / x.n) : '—');
    const rs = (x) => (x.n ? `${fmt.int(x.n)} oyuncu ölçüldü` : 'henüz dolmadı');
    const ud = s.user_days;
    const rev = Number(s.iap_usd) + Number(s.ad_usd);

    main.append(
      group('OYUNCU', [
        tile('Aktif oyuncu', fmt.int(s.dau), `son gün · ${fmt.day(s.to)}`),
        tile('Haftalık aktif', fmt.int(s.wau), 'son 7 gün, tekil'),
        tile('Aylık aktif', fmt.int(s.mau), 'son 30 gün, tekil'),
        tile('Yeni oyuncu', fmt.int(s.new_users), 'seçili aralıkta ilk kez gelen'),
      ]),
      group('TUTUNMA', [
        tile('D1', rv(r.d1), rs(r.d1)),
        tile('D3', rv(r.d3), rs(r.d3)),
        tile('D7', rv(r.d7), rs(r.d7)),
        tile('D14', rv(r.d14), rs(r.d14)),
        tile('D30', rv(r.d30), rs(r.d30)),
      ]),
      group('OYNANIŞ', [
        tile('Oturum / oyuncu', fmt.num(ratio(s.sessions, ud)), 'oyuncu başına günde'),
        tile('Ortalama oturum', fmt.dur(s.avg_session), 'bir açılışta kalma süresi'),
        tile('Günlük süre', fmt.dur(ratio(s.playtime, ud)), 'oyuncu başına günde'),
        tile('Level kazanma', fmt.pct(ratio(s.level_wins, Number(s.level_wins) + Number(s.level_fails))), `${fmt.int(s.level_starts)} level oynandı`),
        tile('Ulaşılan level', s.median_max_level == null ? '—' : fmt.int(s.median_max_level), 'oyuncuların ortanca en yüksek leveli'),
      ]),
      group('PARA', [
        tile('Gelir', fmt.usd(rev), `reklam ${fmt.usd(s.ad_usd)} · satın alma ${fmt.usd(s.iap_usd)}`),
        tile('ARPDAU', fmt.usd(ratio(rev, ud), 3), 'gelir / oyuncu-gün'),
        tile('Ödeyen oyuncu', fmt.int(s.payers), `${fmt.int(s.purchases)} satın alma`),
        tile('Reklam gösterimi', fmt.int(s.impressions), 'geliri gelen gösterim'),
      ]),
    );

    const labels = days.map((d) => fmt.day(d.day) + (d.partial ? '*' : ''));
    const [box1, cv1] = chartBox('Günlük aktif ve yeni oyuncu');
    const [box2, cv2] = chartBox('Günlük reklam ve satın alma geliri');
    main.append(el('div', { class: 'grid2' },
      card('Günlük oyuncu', 'Aktif: o gün oynayan tekil oyuncu. Yeni: ilk kez o gün gelen.', box1),
      card('Günlük gelir', 'Brüt, mağaza payı düşülmeden. Reklam geliri ağların bildirdiği tahmindir.', box2)));
    line(cv1, labels, [
      { label: 'Aktif', data: days.map((d) => d.dau), slot: 1 },
      { label: 'Yeni', data: days.map((d) => d.new), slot: 2 },
    ], { fmt: fmt.int });
    bars(cv2, labels, [
      { label: 'Reklam', data: days.map((d) => Number(d.ad_usd)), slot: 1 },
      { label: 'Satın alma', data: days.map((d) => Number(d.iap_usd)), slot: 2 },
    ], { stacked: true, fmt: (v) => fmt.usd(v), tick: (v) => '$' + v });

    const cols = [
      { h: 'Gün', f: (d) => fmt.day(d.day) + (d.partial ? ' *' : '') },
      { h: 'Yeni', f: (d) => fmt.int(d.new) },
      { h: 'Aktif', f: (d) => fmt.int(d.dau) },
      { h: 'D1', f: (d) => fmt.pct(d.d1), tip: 'O gün gelenlerin ertesi gün dönme oranı' },
      { h: 'D3', f: (d) => fmt.pct(d.d3) },
      { h: 'D7', f: (d) => fmt.pct(d.d7) },
      { h: 'Oturum/oyuncu', f: (d) => fmt.num(ratio(d.sessions, d.dau)) },
      { h: 'Ort. oturum', f: (d) => fmt.dur(d.avg_session) },
      { h: 'Süre/oyuncu', f: (d) => fmt.dur(ratio(d.playtime, d.dau)) },
      { h: 'Level', f: (d) => fmt.int(d.level_starts), tip: 'Başlatılan level sayısı' },
      { h: 'Kazanma', f: (d) => fmt.pct(ratio(d.level_wins, Number(d.level_wins) + Number(d.level_fails))) },
      { h: 'Reklam', f: (d) => fmt.usd(d.ad_usd) },
      { h: 'Satın alma', f: (d) => fmt.usd(d.iap_usd) },
      { h: 'Toplam', f: (d) => fmt.usd(Number(d.ad_usd) + Number(d.iap_usd)) },
    ];
    main.append(card('Günlük rapor',
      'Günler UTC. * bugün, gün bitmedi. Tutunma: o gün gelen yeni oyuncuların sonraki günlerde geri dönme oranı; günü dolmamış hücre boş kalır.',
      table(cols, [...days].reverse())));
  },
};

// ---------------------------------------------------------------------------------------------------------
// Canlı

const live = {
  title: 'Canlı',
  sub: 'Son 24 saatte gelen veriler, geliş saatine göre. 30 saniyede bir kendini yeniler.',
  range: false,
  async render(main, c) {
    const draw = async () => {
      const d = await rpc('hub_live', { p_game: c.game, p_env: c.env });
      if (!c.alive()) return;
      const body = [];
      body.push(group('ŞU AN', [
        tile('Son 5 dakika', fmt.int(d.users_5m), 'tekil oyuncu'),
        tile('Son 60 dakika', fmt.int(d.users_60m), 'tekil oyuncu'),
        tile('Son 24 saat', fmt.int(d.users_24h), 'tekil oyuncu'),
        tile('Bugün aktif', fmt.int(d.dau_today), 'UTC günü'),
        tile('Olay hızı', fmt.num(d.events_60m / 60, 1), 'dakikada, son 1 saat'),
      ]));

      // The last 60 minutes, one bar a minute (empty minutes as zero).
      const counts = new Map(d.per_minute.map((p) => [new Date(p.m).getTime(), p.n]));
      const end = Math.floor(Date.now() / 60000) * 60000;
      const mins = Array.from({ length: 60 }, (_, i) => end - (59 - i) * 60000);
      const [box, cv] = chartBox('Son bir saatte dakika başına gelen olay');
      body.push(card('Dakika başına olay', 'Son 60 dakika.', box));

      body.push(card('Son gelenler', 'En yeni 40 olay. Oyun olayları toplu gönderir; aynı paketle gelenler oyuncunun saatine göre sıralı.', d.latest.length ? table([
        { h: 'Saat', f: (e) => fmt.clock(e.ts), tip: 'Olayın oyuncunun cihazında olduğu an' },
        { h: 'Olay', f: (e) => el('span', { class: 'pill' }, e.name), cls: 't' },
        { h: 'Oyuncu', f: (e) => el('a', { class: 'mono', href: `#/player/${encodeURIComponent(e.user_id)}`, onclick: (ev) => ev.stopPropagation() }, shortId(e.user_id)), cls: 't' },
        { h: 'Ülke', f: (e) => `${flag(e.country)} ${e.country || '—'}`, cls: 't' },
        { h: 'Sürüm', f: (e) => e.app_version || '—', cls: 't' },
        { h: 'Ayrıntı', f: (e) => el('span', { class: 'detail' }, params(e.params)), cls: 'left' },
      ], d.latest, { tall: true }) : empty('Son 24 saatte olay gelmedi.')));

      main.replaceChildren(...body);
      bars(cv, mins.map((m) => new Date(m).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })),
        [{ label: 'Olay', data: mins.map((m) => counts.get(m) || 0), slot: 1 }], { fmt: fmt.int });
    };
    await draw();
    c.every(30000, () => draw().catch(console.error));
  },
};

// ---------------------------------------------------------------------------------------------------------
// Tutunma

// The blue ramp, light to dark (sequential): low values recede toward the card.
const BLUE = ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0', '#2370cd', '#1b64be', '#1757ac', '#0f4a96'];

function heat(p) {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const ramp = dark ? [...BLUE].reverse() : BLUE;
  const i = Math.max(0, Math.min(ramp.length - 1, Math.round((p / 0.6) * (ramp.length - 1))));
  const lightText = dark ? i < 6 : i >= 6;
  return `background:${ramp[i]};color:${lightText ? '#ffffff' : '#14131a'}`;
}

const retention = {
  title: 'Tutunma',
  sub: 'Oyuncular ilk geldikleri günden sonra kaçıncı gün geri dönüyor. Satır: ilk geliş günü.',
  range: true,
  async render(main, c) {
    const rows = await rpc('hub_retention', args(c));
    if (!c.alive()) return;
    if (!rows.length) {
      main.append(noData(c));
      return;
    }
    const N = ['1', '2', '3', '4', '5', '6', '7', '14', '30'];
    // The weighted line on top: everyone who could be measured on that day, together.
    const total = { day: null, size: 0, back: {}, base: {} };
    for (const r of rows) {
      total.size += r.size;
      for (const n of N) {
        if (r.back[n] == null) continue;
        total.back[n] = (total.back[n] || 0) + r.back[n];
        total.base[n] = (total.base[n] || 0) + r.size;
      }
    }
    const cell = (back, size) => {
      if (back == null || !size) return el('span', { class: 'na' }, '—');
      const p = back / size;
      return el('span', { class: 'heat', style: heat(p), title: `${fmt.int(back)} / ${fmt.int(size)} oyuncu` }, fmt.pct(p, 0));
    };
    const cols = [
      { h: 'İlk geliş', f: (r) => (r.day ? fmt.day(r.day) : el('b', {}, 'Hepsi')) },
      { h: 'Oyuncu', f: (r) => fmt.int(r.size) },
      ...N.map((n) => ({
        h: 'D' + n,
        cls: 'cell',
        f: (r) => (r.day ? cell(r.back[n], r.size) : cell(r.back[n], r.base[n])),
      })),
    ];
    main.append(card('Kohort tablosu',
      'Hücre: o gruptan o gün en az bir kez oynayanların oranı. Günü dolmamış hücre boş. Günler UTC. Üstteki "Hepsi" satırı ölçülebilen bütün oyuncuların toplamı.',
      table(cols, [total, ...rows])));
  },
};

// ---------------------------------------------------------------------------------------------------------
// Leveller

function difficulty(winRate, starts) {
  if (winRate == null || starts < 10) return null;
  if (winRate < 0.4) return el('span', { class: 'badge critical' }, icon(ICONS.warn, 12), 'çok zor');
  if (winRate < 0.6) return el('span', { class: 'badge warning' }, icon(ICONS.warn, 12), 'zor');
  return null;
}

function waveBars(waves) {
  const entries = Object.entries(waves || {}).map(([w, n]) => [Number(w), n]);
  if (!entries.length) return el('span', { class: 'na' }, '—');
  const maxWave = Math.max(6, ...entries.map(([w]) => w));
  const top = Math.max(...entries.map(([, n]) => n));
  const byWave = new Map(entries);
  const title = entries.sort((a, b) => a[0] - b[0]).map(([w, n]) => `${w}. dalga: ${n}`).join(', ');
  return el('span', { class: 'waves', title },
    Array.from({ length: maxWave }, (_, i) => {
      const n = byWave.get(i + 1) || 0;
      return el('i', { style: `height:${n ? Math.max(3, Math.round((n / top) * 22)) : 1}px` });
    }));
}

const levels = {
  title: 'Leveller',
  sub: 'Level dengesi: oyuncular nerede takılıyor, nerede kaybediyor, nerede bırakıyor.',
  range: true,
  async render(main, c) {
    const rows = await rpc('hub_levels', args(c));
    if (!c.alive()) return;
    if (!rows.length) {
      main.append(noData(c));
      return;
    }
    const byLevel = new Map(rows.map((r) => [r.level, r]));
    for (const r of rows) {
      r.win = ratio(r.wins, r.starts);
      r.first = ratio(r.first_wins, r.first_players);
      const next = byLevel.get(r.level + 1);
      r.onward = next ? ratio(next.players, r.players) : null;
    }
    const labels = rows.map((r) => String(r.level));
    const [box1, cv1] = chartBox('Level başına kazanma oranı');
    const [box2, cv2] = chartBox('Level başına ulaşan oyuncu');
    main.append(el('div', { class: 'grid2' },
      card('Kazanma oranı', 'Kazanılan / başlatılan. Düşük çubuk: zor level. Soluk çubuk: 10\'dan az deneme, henüz güvenilmez.', box1),
      card('Ulaşan oyuncu', 'O leveli en az bir kez başlatan oyuncu. Düşüşler oyuncunun bıraktığı yerler.', box2)));
    // A level with under 10 tries is drawn faint: too few games to trust its rate yet.
    const css = getComputedStyle(document.body);
    const solid = css.getPropertyValue('--series-1').trim(), faint = css.getPropertyValue('--series-1-faint').trim();
    bars(cv1, labels, [{
      label: 'Kazanma',
      data: rows.map((r) => (r.win == null ? null : Math.round(r.win * 1000) / 10)),
      colors: rows.map((r) => (r.starts < 10 ? faint : solid)),
    }], { max: 100, fmt: (v, i) => `${fmt.pct(v / 100)} (${fmt.int(rows[i].starts)} deneme)`, tick: (v) => '%' + v });
    line(cv2, labels, [{ label: 'Oyuncu', data: rows.map((r) => r.players), slot: 1 }], { fmt: fmt.int });

    const cols = [
      { h: 'Level', f: (r) => el('span', { class: 'lvl' }, el('b', {}, r.level), difficulty(r.win, r.starts)) },
      { h: 'Ulaşan', f: (r) => fmt.int(r.players), tip: 'Leveli başlatan tekil oyuncu' },
      { h: 'Deneme', f: (r) => fmt.int(r.starts) },
      { h: 'Kazanma', f: (r) => fmt.pct(r.win), tip: 'Kazanılan / başlatılan' },
      { h: 'İlk denemede', f: (r) => fmt.pct(r.first), tip: 'İlk denemesinde kazanan oyuncu oranı' },
      { h: 'Kaçıncı denemede', f: (r) => fmt.num(r.win_attempt, 1), tip: 'Kazananlar ortalama kaçıncı denemede kazandı' },
      { h: 'Süre', f: (r) => fmt.dur(r.win_seconds), tip: 'Kazanılan oyunlarda ortanca süre' },
      { h: 'Kayıp', f: (r) => fmt.int(r.fails) },
      { h: 'Düştüğü dalga', f: (r) => waveBars(r.fail_waves), tip: 'Kaybedilen oyunların hangi dalgada bittiği (1→6)' },
      { h: 'Bırakma', f: (r) => fmt.int(r.quits), tip: 'Level ortasında ana ekrana dönme' },
      { h: 'Reklamla diriliş', f: (r) => fmt.int(r.revive_ad) },
      { h: 'Booster', f: (r) => fmt.pct(ratio(r.boosted, r.starts), 0), tip: 'Booster ile başlatılan denemeler' },
      { h: 'Yıldız', f: (r) => fmt.num(r.stars, 1) },
      { h: 'Sonrakine geçen', f: (r) => fmt.pct(r.onward, 0), tip: 'Bu levele ulaşanların kaçı bir sonrakine de ulaştı' },
    ];
    // A row's click opens its detail below (levelDetail).
    const detail = el('div', {});
    for (const r of rows) r._click = () => levelDetail(detail, c, r.level);
    main.append(card('Level tablosu',
      '"Zor" ve "çok zor" işaretleri kazanma oranı %60 ve %40\'ın altındaki levellerde (en az 10 denemesi olanlar). Günler UTC. Bir levele tıkla: ayrıntısı aşağıda.',
      table(cols, rows, { tall: true })));
    main.append(detail);
    levelDetail(detail, c, null);
  },
};

// The why of a level, or of all (level null), from what the game sends with each level's end (2026-12-16,
// supabase/004_level_detail.sql): who hits Granny where she falls, what gets stolen, how long each kind of wave lasts
// and how quiet it is, the wave she falls in, and which items are in the bag of the won and the lost.
const WAVE_KINDS = {
  Normal: 'Normal', Swarm: 'Sürü', ThiefRaid: 'Hırsız baskını', Siege: 'Kuşatma', Heavies: 'Ağır abiler',
  Gold: 'Altın dalgası', Boss: 'Boss', '?': 'Bilinmiyor',
};
const kindName = (k) => WAVE_KINDS[k] || k;

async function levelDetail(box, c, level) {
  const d = await rpc('hub_level_detail', { ...args(c), p_level: level });
  if (!c.alive()) return;
  const title = level == null ? 'Tüm leveller: neden' : `Level ${level}: neden`;
  const all = level == null ? null : el('a', { href: '#', onclick: (e) => { e.preventDefault(); levelDetail(box, c, null); } }, 'tüm levellere dön');
  const head = el('p', { class: 'note' },
    `${fmt.int(d.wins)} kazanma, ${fmt.int(d.fails)} kayıp, ${fmt.int(d.quits)} bırakma. `, all);
  const none = (t) => empty(t);
  const hits = d.hits.length ? table([
    { h: 'Kim', f: (r) => r.who },
    { h: 'Hasar', f: (r) => fmt.int(r.dmg), cls: 'num' },
    { h: 'Pay', f: (r) => fmt.pct(r.share, 0), cls: 'num' },
  ], d.hits) : none('Henüz kayıp yok.');
  const fell = d.fell.length ? table([
    { h: 'Dalga türü', f: (r) => kindName(r.kind) },
    { h: 'Kayıp', f: (r) => fmt.int(r.n), cls: 'num' },
  ], d.fell) : none('Henüz kayıp yok.');
  const waves = d.waves.length ? table([
    { h: 'Dalga türü', f: (r) => kindName(r.kind) },
    { h: 'Dalga', f: (r) => fmt.int(r.n), cls: 'num' },
    { h: 'Süre', f: (r) => fmt.num(r.sec, 0) + ' sn', cls: 'num', tip: 'Ortanca' },
    { h: 'Sessiz', f: (r) => fmt.num(r.quiet, 1) + ' sn', cls: 'num', tip: 'Ekranda 2\'den az düşmanla geçen ortalama süre' },
    { h: '5 sn+ sessiz', f: (r) => fmt.pct(r.quiet5, 0), cls: 'num', tip: 'Sessizliği 5 saniyeyi geçen dalgalar' },
  ], d.waves) : none('Henüz dalga verisi yok.');
  const stolen = d.stolen.length ? table([
    { h: 'Eşya', f: (r) => r.item },
    { h: 'Çalınan', f: (r) => fmt.int(r.n), cls: 'num' },
  ], d.stolen) : none('Hiçbir şey çalınmamış.');
  const items = d.items.length ? table([
    { h: 'Eşya', f: (r) => r.item },
    { h: 'Kazananların çantasında', f: (r) => fmt.int(r.wins), cls: 'num' },
    { h: 'Kaybedenlerin çantasında', f: (r) => fmt.int(r.fails), cls: 'num' },
    { h: 'Kazanma', f: (r) => fmt.pct(r.win, 0), cls: 'num', tip: 'Bu eşya çantadayken biten oyunların kazanılan payı' },
  ], d.items) : none('Henüz çanta verisi yok.');
  box.replaceChildren(
    el('div', { class: 'card-head' }, el('h2', {}, title), head),
    el('div', { class: 'grid2' },
      card('Granny\'yi kim vurdu', 'Kaybedilen oyunlarda Granny\'nin canını kim aldı.', hits),
      card('Hangi dalgada düştü', 'Kaybedilen oyunların bittiği dalganın türü.', fell)),
    el('div', { class: 'grid2' },
      card('Dalga süreleri', 'Temizlenen dalgalar, türe göre. Sessiz: ekranda 2\'den az düşmanla geçen süre (sıkıcılık).', waves),
      card('Çalınanlar', 'Hırsızların kaçırdığı eşyalar.', stolen)),
    card('Çantadaki eşyalar', 'Oyun biterken çantada olan eşyalar: kazananlarda ve kaybedenlerde kaç kez.', items));
  if (level != null) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------------------------------------------------------------------------------------------------------
// Oyuncular

const players = {
  title: 'Oyuncular',
  sub: 'Her kurulum rastgele bir numarayla görünür; isim, e-posta ya da reklam kimliği yok.',
  range: false,
  async render(main, c) {
    const envs = envList(c.env);
    const q = c.state.playerQuery;
    let list = sb.from('players').select('*').eq('game', c.game).in('env', envs).order('last_seen', { ascending: false }).limit(100);
    if (q) list = list.ilike('user_id', `%${q}%`);
    const count = (f) => f(sb.from('players').select('user_id', { count: 'exact', head: true }).eq('game', c.game).in('env', envs));
    const todayStart = new Date(c.to + 'T00:00:00Z').toISOString();
    const [res, all, payers, fresh, active] = await Promise.all([
      list,
      count((x) => x),
      count((x) => x.gt('iap_usd', 0)),
      count((x) => x.gte('first_seen', todayStart)),
      count((x) => x.gte('last_seen', todayStart)),
    ]);
    for (const r of [res, all, payers, fresh, active]) if (r.error) throw r.error;
    if (!c.alive()) return;

    main.append(group('TOPLAM', [
      tile('Oyuncu', fmt.int(all.count), 'bugüne kadar'),
      tile('Bugün gelen', fmt.int(active.count), 'UTC günü'),
      tile('Bugün yeni', fmt.int(fresh.count), 'ilk kez bugün'),
      tile('Ödeyen', fmt.int(payers.count), 'en az bir satın alma'),
    ]));

    const input = el('input', { type: 'search', placeholder: 'Oyuncu numarasıyla ara', value: q });
    const search = el('form', {
      class: 'search',
      onsubmit: (e) => {
        e.preventDefault();
        c.state.playerQuery = input.value.trim();
        c.rerender();
      },
    }, input, el('button', { class: 'btn small', type: 'submit' }, 'Ara'));

    const rows = (res.data || []).map((p) => ({ ...p, _click: () => (location.hash = `#/player/${encodeURIComponent(p.user_id)}`) }));
    main.append(card('Oyuncu listesi', 'Son görülene göre, en fazla 100. Satıra tıkla: oyuncunun bütün olayları.', search,
      rows.length ? table([
        { h: 'Oyuncu', f: (p) => el('span', { class: 'mono' }, shortId(p.user_id)) },
        { h: 'Son görülme', f: (p) => fmt.ago(p.last_seen), cls: 't' },
        { h: 'İlk geliş', f: (p) => fmt.dateTime(p.first_seen), cls: 't' },
        { h: 'Ülke', f: (p) => `${flag(p.country)} ${p.country || '—'}`, cls: 't' },
        { h: 'Cihaz', f: (p) => fmt.platform(p.platform), cls: 't' },
        { h: 'Sürüm', f: (p) => p.last_version || '—', cls: 't' },
        { h: 'Oturum', f: (p) => fmt.int(p.sessions) },
        { h: 'En yüksek level', f: (p) => fmt.int(p.max_level) },
        { h: 'Satın alma', f: (p) => (Number(p.iap_usd) > 0 ? fmt.usd(p.iap_usd) : '—') },
        { h: 'Reklam', f: (p) => fmt.usd(p.ad_usd, 3) },
        { h: 'Veri', f: (p) => (p.env === 'prod' ? 'gerçek' : 'test'), cls: 't' },
      ], rows, { tall: true }) : empty(q ? 'Bu numarayla oyuncu yok.' : 'Henüz oyuncu yok.')));
  },
};

const player = {
  title: 'Oyuncu',
  sub: 'Bir oyuncunun bütün yolculuğu, en yeniden eskiye.',
  range: false,
  env: false,
  async render(main, c) {
    const id = c.arg;
    const [pRes, eRes] = await Promise.all([
      sb.from('players').select('*').eq('game', c.game).eq('user_id', id).order('last_seen', { ascending: false }).limit(1),
      sb.from('events').select('ts,name,session_id,params,country,app_version,env').eq('game', c.game).eq('user_id', id)
        .order('ts', { ascending: false }).order('seq', { ascending: false }).limit(400),
    ]);
    if (pRes.error) throw pRes.error;
    if (eRes.error) throw eRes.error;
    if (!c.alive()) return;
    const p = pRes.data?.[0];
    main.append(el('a', { class: 'back', href: '#/players' }, icon(ICONS.back, 16), 'Oyuncular'));
    if (!p) {
      main.append(empty('Bu oyuncu bulunamadı.'));
      return;
    }
    main.append(el('p', { class: 'mono id' }, p.user_id),
      group('OYUNCU', [
        tile('İlk geliş', fmt.dateTime(p.first_seen), p.first_version ? `sürüm ${p.first_version}` : null),
        tile('Son görülme', fmt.ago(p.last_seen), fmt.dateTime(p.last_seen)),
        tile('Ülke', `${flag(p.country)} ${p.country || '—'}`, fmt.platform(p.platform)),
        tile('Oturum', fmt.int(p.sessions), `${fmt.int(p.events)} olay`),
        tile('En yüksek level', fmt.int(p.max_level), 'kazanılan'),
        tile('Satın alma', fmt.usd(p.iap_usd), `reklam ${fmt.usd(p.ad_usd, 3)}`),
      ]));
    let last = null;
    const rows = (eRes.data || []).map((e) => {
      const cls = last && e.session_id !== last ? 'session-break' : null;
      last = e.session_id;
      return { ...e, _cls: cls };
    });
    main.append(card('Olaylar', 'Çizgi: yeni oturum. En fazla 400 olay.', table([
      { h: 'Zaman', f: (e) => fmt.full(e.ts) },
      { h: 'Olay', f: (e) => el('span', { class: 'pill' }, e.name), cls: 't' },
      { h: 'Ayrıntı', f: (e) => el('span', { class: 'detail' }, params(e.params)), cls: 'left' },
      { h: 'Sürüm', f: (e) => e.app_version || '—', cls: 't' },
    ], rows, { tall: true })));
  },
};

// ---------------------------------------------------------------------------------------------------------
// Uzaktan ayar

const TYPES = [['int', 'Tam sayı'], ['float', 'Ondalık sayı'], ['bool', 'Açık / kapalı'], ['string', 'Yazı'], ['json', 'JSON']];

function typeOf(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'string') return 'string';
  return 'json';
}

function parseValue(type, raw) {
  const s = String(raw).trim();
  switch (type) {
    case 'int':
      if (!/^-?\d+$/.test(s)) throw new Error('Tam sayı yaz (ör. 8).');
      return parseInt(s, 10);
    case 'float': {
      const n = Number(s.replace(',', '.'));
      if (s === '' || !isFinite(n)) throw new Error('Sayı yaz (ör. 1,5).');
      return n;
    }
    case 'bool':
      return s === 'true';
    case 'string':
      return String(raw);
    default:
      try {
        return JSON.parse(s);
      } catch (e) {
        throw new Error('JSON okunamadı: ' + e.message);
      }
  }
}

const shown = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

const config = {
  title: 'Uzaktan ayar',
  sub: 'Oyunu güncellemeden değiştirilebilen değerler. Oyun bunları her açılışta okur; değişiklik bir sonraki açılışta geçerli olur.',
  range: false,
  env: false,
  async render(main, c) {
    const [vRes, hRes] = await Promise.all([
      sb.from('rc_values').select('*').eq('game', c.game).order('key'),
      sb.from('rc_history').select('*').eq('game', c.game).order('id', { ascending: false }).limit(30),
    ]);
    if (vRes.error) throw vRes.error;
    if (hRes.error) throw hRes.error;
    if (!c.alive()) return;
    const values = vRes.data || [];
    const history = hRes.data || [];
    const version = history[0]?.id || 0;

    const editorSlot = el('div', {});
    const openEditor = (row) => {
      const editing = !!row;
      const type = el('select', {}, TYPES.map(([v, t]) => el('option', { value: v }, t)));
      type.value = editing ? typeOf(row.value) : 'int';
      const key = el('input', { placeholder: 'ör. inter_from_level', value: editing ? row.key : '', disabled: editing });
      const valueBox = el('div', {});
      let valueInput;
      const drawValue = () => {
        const current = valueInput ? valueInput.value : editing ? shown(row.value) : '';
        if (type.value === 'bool') {
          valueInput = el('select', {}, el('option', { value: 'true' }, 'Açık (true)'), el('option', { value: 'false' }, 'Kapalı (false)'));
          valueInput.value = current === 'false' ? 'false' : 'true';
        } else if (type.value === 'json') {
          valueInput = el('textarea', { rows: 6, class: 'mono', value: editing && typeof row.value === 'object' ? JSON.stringify(row.value, null, 2) : current });
        } else {
          valueInput = el('input', { value: current });
        }
        valueBox.replaceChildren(valueInput);
      };
      drawValue();
      type.addEventListener('change', drawValue);
      const note = el('input', { placeholder: 'Ne işe yarar? (isteğe bağlı)', value: editing ? row.note || '' : '' });
      const msg = el('p', { class: 'msg' });
      const save = el('button', { class: 'btn', type: 'submit' }, 'Kaydet');
      const form = el('form', {
        class: 'editor',
        onsubmit: async (e) => {
          e.preventDefault();
          msg.textContent = '';
          const k = key.value.trim();
          if (!/^[A-Za-z0-9_]{2,64}$/.test(k)) {
            msg.textContent = 'Anahtar: harf, rakam ve alt çizgi (2-64 karakter).';
            return;
          }
          let value;
          try {
            value = parseValue(type.value, valueInput.value);
          } catch (err) {
            msg.textContent = err.message;
            return;
          }
          if (!editing && values.some((v) => v.key === k)) {
            msg.textContent = 'Bu anahtar zaten var; listeden düzenle.';
            return;
          }
          save.disabled = true;
          const { error } = await sb.from('rc_values').upsert({ game: c.game, key: k, value, note: note.value.trim() || null });
          save.disabled = false;
          if (error) msg.textContent = 'Kaydedilemedi: ' + error.message;
          else c.rerender();
        },
      },
      el('h3', {}, editing ? `Düzenle: ${row.key}` : 'Yeni ayar'),
      el('label', {}, 'Anahtar', key),
      el('label', {}, 'Tür', type),
      el('label', {}, 'Değer', valueBox),
      el('label', {}, 'Not', note),
      el('div', { class: 'row' }, save, el('button', { class: 'btn ghost', type: 'button', onclick: () => editorSlot.replaceChildren() }, 'Vazgeç')),
      msg);
      editorSlot.replaceChildren(form);
      (editing ? valueInput : key).focus();
    };

    const removeButton = (row) => {
      const b = el('button', { class: 'link danger' }, 'Sil');
      b.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (b.dataset.sure !== '1') {
          b.dataset.sure = '1';
          b.textContent = 'Emin misin? Sil';
          setTimeout(() => {
            b.dataset.sure = '';
            b.textContent = 'Sil';
          }, 4000);
          return;
        }
        const { error } = await sb.from('rc_values').delete().eq('game', c.game).eq('key', row.key);
        if (error) alertBox(main, 'Silinemedi: ' + error.message);
        else c.rerender();
      });
      return b;
    };

    main.append(
      el('div', { class: 'toolbar' },
        el('span', { class: 'pill big' }, `Sürüm v${version}`),
        el('span', { class: 'muted' }, `${values.length} ayar`),
        el('span', { class: 'grow' }),
        el('button', { class: 'btn', onclick: () => openEditor(null) }, '+ Yeni ayar')),
      editorSlot,
      card('Ayarlar', 'Değer oyuna gider; oyunda kullanılmayan bir anahtar hiçbir şeyi değiştirmez.', values.length ? table([
        { h: 'Anahtar', f: (r) => el('span', { class: 'mono' }, r.key) },
        { h: 'Tür', f: (r) => TYPES.find(([v]) => v === typeOf(r.value))[1], cls: 't' },
        { h: 'Değer', f: (r) => el('span', { class: 'mono value' }, shown(r.value)), cls: 'left' },
        { h: 'Not', f: (r) => r.note || '', cls: 'left' },
        { h: 'Değişti', f: (r) => fmt.ago(r.updated_at), cls: 't' },
        { h: '', f: (r) => el('span', { class: 'actions' }, el('button', { class: 'link', onclick: () => openEditor(r) }, 'Düzenle'), removeButton(r)) },
      ], values) : empty('Henüz ayar yok. "+ Yeni ayar" ile ekle.')),
      card('Geçmiş', 'Son 30 değişiklik. Her değişiklik sürüm numarasını bir artırır.', history.length ? table([
        { h: 'Sürüm', f: (h) => 'v' + h.id },
        { h: 'Zaman', f: (h) => fmt.dateTime(h.changed_at), cls: 't' },
        { h: 'Anahtar', f: (h) => el('span', { class: 'mono' }, h.key), cls: 't' },
        { h: 'Eski', f: (h) => el('span', { class: 'mono value' }, h.old_value == null ? '—' : shown(h.old_value)), cls: 'left' },
        { h: 'Yeni', f: (h) => el('span', { class: 'mono value' }, h.new_value == null ? 'silindi' : shown(h.new_value)), cls: 'left' },
        { h: 'Kim', f: (h) => h.changed_by || '—', cls: 't' },
      ], history) : empty('Henüz değişiklik yok.')),
    );
  },
};

function alertBox(main, text) {
  main.prepend(el('div', { class: 'problem' }, icon(ICONS.warn), ' ', text));
}

export const pages = { overview, live, retention, levels, players, player, config };

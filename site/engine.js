// 南関予想ラボの計算エンジン（画面とは独立。Nodeでも動く）
// 1行 = 1頭の1走。race = {key,date,day,venue,no,dist,turn,going,cls,runners:[...]}
(function (root) {
  'use strict';

  /* ---------- 乱数 ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const normal = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const dayOf = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
  const dateOf = d => new Date(d * 864e5).toISOString().slice(0, 10);

  /* ---------- CSV ---------- */
  const VENUE = { 42: '浦和', 43: '船橋', 44: '大井', 45: '川崎' };
  const FIELDS = [
    ['date', '日付', 1, ['日付', '開催日', '年月日', 'date', 'race_date']],
    ['venue', '競馬場', 1, ['競馬場', '場', '場名', '開催場所', 'keibajo_code', 'venue', 'place_name']],
    ['no', 'レース番号', 1, ['レース番号', 'r', 'レース', 'race_bango', 'race_number']],
    ['dist', '距離', 1, ['距離', 'kyori', 'distance']],
    ['horse', '馬名', 1, ['馬名', 'bamei', 'horse', 'horse_name']],
    ['num', '馬番', 1, ['馬番', 'umaban', 'horse_number']],
    ['finish', '着順', 1, ['着順', '確定着順', 'kakutei_chakujun', 'finish', 'finish_position']],
    ['time', '走破タイム', 1, ['走破タイム', 'タイム', 'soha_time', 'time', 'finish_time']],
    ['odds', '単勝オッズ', 0, ['単勝オッズ', '単勝', 'tansho_odds', 'odds', 'win_odds']],
    ['weight', '斤量', 0, ['斤量', '負担重量', 'futan_juryo', 'weight_carried', 'jockey_weight']],
    ['jockey', '騎手', 0, ['騎手', '騎手名', 'kishumei_ryakusho', 'jockey', 'jockey_name']],
    ['gate', '枠番', 0, ['枠番', '枠', 'wakuban', 'frame_number', 'bracket_number']],
    ['id', '馬ID', 0, ['馬id', '血統登録番号', 'ketto_toroku_bango', 'horse_id']],
    ['turn', '回り', 0, ['回り', '右左', 'direction']],
    ['going', '馬場状態', 0, ['馬場状態', '馬場', 'babajotai_code_dirt', 'track_condition']],
    ['post', '発走', 0, ['発走', '発走時刻', 'post_time']],
    ['pop', '人気', 0, ['人気', '単勝人気', 'tansho_ninkijun']],
    ['pos', '通過率', 0, ['通過率']],
    ['bw', '馬体重', 0, ['馬体重']], ['dbw', '増減', 0, ['増減', '馬体重増減']], ['last3', '上がり', 0, ['上がり', '上がり3f']],
    ['trainer', '調教師', 0, ['調教師']], ['sex', '性', 0, ['性', '性別']], ['age', '齢', 0, ['齢', '年齢']], ['prize', '賞金', 0, ['賞金']], ['pos4', '四角率', 0, ['四角率']], ['r3', 'レース上がり', 0, ['レース上がり']],
    ['cls', 'クラス', 0, ['クラス', '条件', 'race_class']]
  ];

  function parseCSV(text) {
    text = text.replace(/^\ufeff/, '');
    const first = text.slice(0, text.search(/\r?\n|$/));
    const sep = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
      } else if (c === '"') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
    const header = (rows.shift() || []).map(s => s.trim());
    return { header, rows: rows.filter(r => r.some(c => c.trim())) };
  }

  function guessMap(header) {
    const low = header.map(h => h.toLowerCase().normalize('NFKC')), map = {};
    for (const [k, , , names] of FIELDS) {
      map[k] = -1;
      for (const n of names) { const i = low.indexOf(n); if (i >= 0) { map[k] = i; break; } }
    }
    // PC-KEIBA のように年と月日が別の列のとき
    const y = low.indexOf('kaisai_nen'), md = low.indexOf('kaisai_tsukihi');
    if (map.date < 0 && y >= 0 && md >= 0) { map.date = y; map.md = md; }
    return map;
  }

  function parseDate(s) {
    s = s.normalize('NFKC').trim();
    let m = s.match(/^(\d{4})(\d{2})(\d{2})$/) || s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
  }
  function parseTime(s) {
    s = s.normalize('NFKC').trim();
    let m = s.match(/^(\d):(\d{1,2})[.:](\d)$/);
    if (m) return +m[1] * 60 + +m[2] + +m[3] / 10;
    if (/^\d{4}$/.test(s)) return +s[0] * 60 + +s.slice(1, 3) + +s[3] / 10; // 1413 → 1:41.3
    const v = parseFloat(s);
    return v > 30 && v < 300 ? v : null;
  }
  function parseOdds(s) {
    s = s.normalize('NFKC').trim();
    const v = /^0\d{3}$|^\d{4}$/.test(s) ? +s / 10 : parseFloat(s); // 0035 → 3.5
    return v >= 1 ? v : null;
  }

  function buildRaces(csv, map) {
    const get = (r, k) => (map[k] >= 0 && r[map[k]] != null ? r[map[k]].trim() : '');
    const by = new Map();
    let bad = 0;
    for (const r of csv.rows) {
      const date = parseDate(get(r, 'date') + (map.md >= 0 ? (r[map.md] || '').trim().padStart(4, '0') : ''));
      const no = parseInt(get(r, 'no').normalize('NFKC'), 10), num = parseInt(get(r, 'num'), 10);
      const dist = parseInt(get(r, 'dist').normalize('NFKC').replace(/\D/g, ''), 10), horse = get(r, 'horse');
      if (!date || !no || !num || !dist || !horse) { bad++; continue; }
      const v = get(r, 'venue'), venue = VENUE[+v] || v.replace(/競馬場$/, '');
      const key = `${date}|${venue}|${no}`;
      if (!by.has(key)) by.set(key, { key, date, day: dayOf(date), venue, no, dist, turn: get(r, 'turn'), going: get(r, 'going'), cls: get(r, 'cls'), post: get(r, 'post'), prize: +get(r, 'prize') || null, r3: +get(r, 'r3') || null, runners: [] });
      const f = get(r, 'finish').normalize('NFKC'), fin = /^\d+/.test(f) ? parseInt(f, 10) : 0;
      let w = parseFloat(get(r, 'weight').replace(/^[^\d]+/, '')); if (w > 100) w /= 10;
      const out = /取消|除外/.test(f);
      by.get(key).runners.push({
        num, gate: parseInt(get(r, 'gate'), 10) || 0, horse, id: get(r, 'id') || horse, jockey: get(r, 'jockey'),
        weight: w || null, finish: fin || null, time: fin ? parseTime(get(r, 'time')) : null, odds: parseOdds(get(r, 'odds')), pop: parseInt(get(r, 'pop'), 10) || null, pos4: get(r, 'pos4') === '' ? null : +get(r, 'pos4'), bw: +get(r, 'bw') || null, dbw: get(r, 'bw') && get(r, 'dbw') !== '' ? +get(r, 'dbw') : null, last3: +get(r, 'last3') || null, trainer: get(r, 'trainer'), sex: get(r, 'sex'), age: +get(r, 'age') || null, pos: get(r, 'pos') === '' ? null : +get(r, 'pos'), out
      });
    }
    return { races: finishRaces([...by.values()]), bad };
  }

  function finishRaces(races) {
    for (const r of races) {
      r.runners.sort((a, b) => a.num - b.num);
      const n = r.runners.length, single = n <= 8 ? 8 : Math.max(0, 16 - n);
      for (const h of r.runners) if (!h.gate) h.gate = h.num <= single ? h.num : Math.min(8, single + Math.ceil((h.num - single) / 2));
      r.done = r.runners.some(h => h.finish);
      if (!/右|左/.test(r.turn)) r.turn = r.venue === '大井' ? '右' : '左';
    }
    return races.sort((a, b) => a.day - b.day || a.venue.localeCompare(b.venue) || a.no - b.no);
  }

  /* ---------- 架空データ ---------- */
  function sample(seed = 29) {
    const R = rng(seed), N = () => normal(R), pick = a => a[Math.floor(R() * a.length)];
    const A = ['ミナト', 'シオカゼ', 'カモメ', 'ヨイノ', 'スナハマ', 'ハネダ', 'トモシビ', 'ウンガ', 'アサギリ', 'ネオン', 'タマガワ', 'ランプ', 'ツキミ', 'コハク', 'イナズマ', 'ホシゾラ', 'ベイ', 'ナギサ', 'オオツブ', 'ユウヅキ'];
    const B = ['ドロップ', 'マーチ', 'ステップ', 'ポケット', 'リボン', 'ダンサー', 'ロケット', 'サイダー', 'ノート', 'キャラメル', 'パレード', 'シグナル', 'ブリッジ', 'ワルツ', 'コンパス', 'ビスケット', 'テンポ', 'ラジオ', 'フラッグ', 'カーブ'];
    const names = new Set();
    while (names.size < 380) names.add(pick(A) + pick(B));
    const V = { 大井: [1200, 1400, 1600, 1800], 船橋: [1000, 1200, 1500, 1600], 川崎: [900, 1400, 1500, 1600], 浦和: [800, 1400, 1500] };
    const vs = Object.keys(V), off = { 大井: 0, 船橋: 0.6, 川崎: 1.4, 浦和: 1.1 };
    const horses = [...names].map(name => ({ name, a: N() * 1.0, v: Object.fromEntries(vs.map(v => [v, N() * 0.35])) }));
    const jockeys = Array.from({ length: 36 }, (_, i) => ({ name: '騎手' + String(i + 1).padStart(2, '0'), a: N() * 0.25 }));
    horses.sort((x, y) => y.a + N() * 0.5 - (x.a + N() * 0.5));
    const GO = ['良', '良', '良', '稍重', '重', '不良'];
    const races = [], end = dayOf('2026-12-30'), used = new Map();
    const make = (day, venue, no, upcoming, going, dayFx) => {
      const cls = Math.min(5, Math.floor((no - 1) / 2)), size = 8 + Math.floor(R() * 5);
      const lo = Math.max(0, Math.min(290, Math.floor((5 - cls) * 380 / 6 + N() * 22))), pool = horses.slice(lo, lo + 90).filter(h => day - (used.get(h.name) ?? -99) >= 9);
      const field = [];
      while (field.length < size && pool.length) field.push(pool.splice(Math.floor(R() * pool.length), 1)[0]);
      if (field.length < 6) return;
      const dist = pick(V[venue]);
      const gEff = { 良: 0, 稍重: -0.4, 重: -0.9, 不良: -0.7 }[going] + dayFx + N() * 0.3, k = dist / 1600;
      const runs = field.map((h, i) => {
        used.set(h.name, day);
        const j = pick(jockeys), weight = pick([54, 55, 56, 56, 57]), s = h.a + h.v[venue] + j.a - 0.08 * (weight - 56);
        return { h, num: i + 1, j, weight, s, perf: s + N() * 0.85 };
      });
      // 市場オッズ：真の強さを雑音つきで見ていて、穴馬がやや過剰に売れる
      const e = runs.map(r => Math.exp(1.25 * (r.s + N() * 0.2))), S = e.reduce((a, b) => a + b, 0);
      const base = 101.5 * k + 3.2 * (k - 1) + off[venue] + gEff;
      const order = [...runs].sort((a, b) => b.perf - a.perf);
      races.push({
        key: `${dateOf(day)}|${venue}|${no}`, date: dateOf(day), day, venue, no, dist, going, turn: venue === '大井' ? '右' : '左', cls: ['C3', 'C2', 'C1', 'B3', 'B1', 'A2'][cls],
        runners: runs.map((r, i) => ({
          num: r.num, gate: 0, horse: r.h.name, id: r.h.name, jockey: r.j.name, weight: r.weight, out: false,
          finish: upcoming ? null : order.indexOf(r) + 1, time: upcoming ? null : Math.round((base - r.perf * k) * 10) / 10,
          odds: Math.max(1.1, Math.round(8 / (e[i] / S * 0.94 + 0.06 / runs.length)) / 10)
        }))
      });
    };
    for (let d = end - 540; d < end; d += 6) { const v = pick(vs), g = pick(GO), x = N() * 0.3; for (let no = 1; no <= 12; no++) make(d, v, no, false, g, x); }
    for (let no = 1; no <= 12; no++) make(end, '大井', no, true, '良', 0);
    return { races: finishRaces(races), truth: Object.fromEntries(horses.map(h => [h.name, h.a])) };
  }

  /* ---------- 能力の推定（変量効果モデル） ----------
     1600m換算タイム = コース(場×距離) + その日の馬場差 + レースのペース差
                      + 馬 + 馬×競馬場 + 騎手 + β×斤量 + 誤差
     コース以外はすべて変量効果。分散はデータから推定し、走数の少ない馬ほど平均に寄せる。 */
  function fit(races, asOf, half = 240, cap = 6, iters = 60) {
    const obs = [], H = new Map(), HV = new Map(), J = new Map(), C = new Map(), D = new Map();
    const idx = (m, k) => { let i = m.get(k); if (i === undefined) { i = m.size; m.set(k, i); } return i; };
    let nr = 0;
    for (const r of races) {
      if (!r.done || r.day >= asOf) continue;
      const ok = r.runners.filter(h => h.finish && h.time);
      if (ok.length < 3) continue;
      const k = 1600 / r.dist, best = Math.min(...ok.map(h => h.time)), w = Math.pow(0.5, (asOf - r.day) / half);
      for (const h of ok) obs.push({ day: r.day,
        y: -(best * k + Math.min((h.time - best) * k, cap)), w, c: idx(C, `${r.venue}|${r.dist}|${r.turn}`), d: idx(D, r.date + '|' + r.venue), r: nr, h: idx(H, h.id), v: idx(HV, h.id + '|' + r.venue),
        j: h.jockey ? idx(J, h.jockey) : -1, x: h.weight ? h.weight - 56 : 0
      });
      nr++;
    }
    const n = obs.length, e = { c: new Float64Array(C.size), d: new Float64Array(D.size), r: new Float64Array(nr), h: new Float64Array(H.size), v: new Float64Array(HV.size), j: new Float64Array(J.size) };
    const pv = { h: new Float64Array(H.size), v: new Float64Array(HV.size), j: new Float64Array(J.size) };
    const KS = ['c', 'd', 'r', 'h', 'v', 'j'], W = {}, res = new Float64Array(n);
    for (const k of KS) { W[k] = new Float64Array(e[k].length); for (const o of obs) if (o[k] >= 0) W[k][o[k]] += o.w; }
    let s2 = 0.8, t2 = { d: 0.3, r: 0.2, h: 0.8, v: 0.1, j: 0.05 }, beta = 0, lost = nr;
    obs.forEach((o, i) => { res[i] = o.y; });
    for (let it = 0; n && it < iters; it++) {
      for (const k of KS) {
        const sum = new Float64Array(e[k].length), lam = k === 'c' ? 1e-6 : s2 / t2[k];
        for (let i = 0; i < n; i++) { const o = obs[i]; if (o[k] >= 0) sum[o[k]] += o.w * (res[i] + e[k][o[k]]); }
        const nw = sum.map((s, i) => s / (W[k][i] + lam));
        for (let i = 0; i < n; i++) { const o = obs[i]; if (o[k] >= 0) res[i] += e[k][o[k]] - nw[o[k]]; }
        e[k] = nw;
        if (k !== 'c' && nw.length) {
          let q = 0;
          if (k === 'r') { lost = 0; for (const w of W.r) lost += w / (w + lam); }
          for (let i = 0; i < nw.length; i++) { const u = s2 / (W[k][i] + lam); if (pv[k]) pv[k][i] = u; q += nw[i] * nw[i] + u; }
          t2[k] = Math.max(0.005, q / nw.length);
        }
      }
      let a = 0, b = 5, c = 0, d = 0;
      for (let i = 0; i < n; i++) { const o = obs[i]; a += o.w * o.x * (res[i] + beta * o.x); b += o.w * o.x * o.x; }
      const nb = a / b;
      for (let i = 0; i < n; i++) res[i] += (beta - nb) * obs[i].x;
      beta = nb;
      for (let i = 0; i < n; i++) { c += obs[i].w * res[i] * res[i]; d += obs[i].w; }
      // レース効果で失う自由度を補正
      s2 = Math.max(0.05, c / d * n / Math.max(1, n - lost));
    }
    return { obs, H, HV, J, e, pv, s2, t2, beta, n, nr, asOf };
  }

  function rate(f, r) {
    const list = r.runners.filter(h => !h.out).map(h => {
      const i = f.H.get(h.id), v = f.HV.get(h.id + '|' + r.venue), j = f.J.get(h.jockey);
      return {
        run: h, seen: i !== undefined, ab: i === undefined ? 0 : f.e.h[i], abVar: i === undefined ? f.t2.h : f.pv.h[i],
        ven: v === undefined ? 0 : f.e.v[v], venVar: v === undefined ? f.t2.v : f.pv.v[v], joc: j === undefined ? 0 : f.e.j[j], kg: h.weight ? f.beta * (h.weight - 56) : 0
      };
    });
    // 走ったことのない馬は、同じレースの相手の平均とみなす（クラスの目安）
    const known = list.filter(x => x.seen), avg = known.reduce((s, x) => s + x.ab, 0) / (known.length || 1);
    for (const x of list) {
      if (!x.seen) x.ab = avg;
      x.mu = x.ab + x.ven + x.joc + x.kg;
      x.sd = Math.sqrt(x.abVar + x.venVar + f.s2);
    }
    return list;
  }

  /* ---------- シミュレーション ---------- */
  function draws(n, m, seed) { const R = rng(seed), z = new Float64Array(n * m); for (let i = 0; i < z.length; i++) z[i] = normal(R); return z; }
  const cache = new Map();
  const pool = (n, m) => { const k = n + 'x' + m; if (!cache.has(k)) cache.set(k, draws(n, m, 7 + n)); return cache.get(k); };

  function winProb(mu, sd, m) {
    const n = mu.length, z = pool(n, m), c = new Float64Array(n);
    for (let s = 0; s < m; s++) {
      let b = 0, bv = -1e9;
      for (let i = 0; i < n; i++) { const v = mu[i] + sd[i] * z[s * n + i]; if (v > bv) { bv = v; b = i; } }
      c[b]++;
    }
    return Array.from(c, x => (x + 0.5) / (m + 0.5 * n));
  }
  const market = o => { const s = o.reduce((a, x) => a + 1 / x, 0); return o.map(x => 1 / x / s); };
  function blend(pm, pk, [a, b]) {
    const u = pm.map((p, i) => a * Math.log(p) + b * Math.log(pk[i])), mx = Math.max(...u), e = u.map(x => Math.exp(x - mx)), s = e.reduce((x, y) => x + y, 0);
    return e.map(x => x / s);
  }
  // 勝率が target になるように平均をずらす（2・3着の確率も同じモデルから出すため）
  function calibrate(mu, sd, target) {
    mu = mu.slice();
    for (let k = 0; k < 14; k++) { const p = winProb(mu, sd, 4000); for (let i = 0; i < mu.length; i++) mu[i] += 0.55 * sd[i] * (Math.log(target[i]) - Math.log(p[i])); }
    return mu;
  }

  function simulate(mu, sd, m = 10000) {
    const n = mu.length, z = pool(n, m), out = { win: new Float64Array(n), top3: new Float64Array(n), T: new Map(), m };
    const v = new Float64Array(n);
    for (let s = 0; s < m; s++) {
      let a = -1, b = -1, c = -1;
      for (let i = 0; i < n; i++) {
        v[i] = mu[i] + sd[i] * z[s * n + i];
        if (a < 0 || v[i] > v[a]) { c = b; b = a; a = i; } else if (b < 0 || v[i] > v[b]) { c = b; b = i; } else if (c < 0 || v[i] > v[c]) c = i;
      }
      out.win[a]++; out.top3[a]++; if (b >= 0) out.top3[b]++; if (c >= 0) out.top3[c]++;
      const k = a * 10000 + (b + 1) * 100 + c + 1; out.T.set(k, (out.T.get(k) || 0) + 1);
    }
    out.win = Array.from(out.win, x => x / m); out.top3 = Array.from(out.top3, x => x / m);
    return out;
  }

  // 券種ごとの確率
  function tickets(sim, nums) {
    const t = { 単勝: {}, 複勝: {}, 馬連: {}, ワイド: {}, 馬単: {}, 三連複: {}, 三連単: {} };
    const add = (o, k, c) => { o[k] = (o[k] || 0) + c / sim.m; }, j = a => [...a].sort((x, y) => x - y).join('-');
    for (const [k, c] of sim.T) {
      const a = nums[Math.floor(k / 10000)], b = nums[Math.floor(k / 100) % 100 - 1], d = nums[k % 100 - 1];
      if (b === undefined || d === undefined) continue;
      add(t.単勝, a, c); for (const x of [a, b, d]) add(t.複勝, x, c);
      add(t.馬連, j([a, b]), c); add(t.馬単, `${a}→${b}`, c);
      add(t.ワイド, j([a, b]), c); add(t.ワイド, j([a, d]), c); add(t.ワイド, j([b, d]), c);
      add(t.三連複, j([a, b, d]), c); add(t.三連単, `${a}→${b}→${d}`, c);
    }
    return Object.fromEntries(Object.entries(t).map(([k, o]) => [k, Object.entries(o).sort((x, y) => y[1] - x[1])]));
  }

  /* ---------- 検証（必ず過去だけで学習して未来を当てる） ---------- */
  // 条件付きロジット：勝率 ∝ モデル^a × 市場^b
  function fitBlend(P) {
    let a = 0.5, b = 0.5;
    for (let it = 0; it < 40; it++) {
      let ga = -0.5 * (a - 0.5), gb = -0.5 * (b - 0.5), haa = 0.5, hbb = 0.5, hab = 0;
      for (const r of P) {
        const q = blend(r.pm, r.pk, [a, b]), x = r.pm.map(Math.log), y = r.pk.map(Math.log);
        let ex = 0, ey = 0, xx = 0, yy = 0, xy = 0;
        q.forEach((p, i) => { ex += p * x[i]; ey += p * y[i]; xx += p * x[i] * x[i]; yy += p * y[i] * y[i]; xy += p * x[i] * y[i]; });
        ga += x[r.w] - ex; gb += y[r.w] - ey; haa += xx - ex * ex; hbb += yy - ey * ey; hab += xy - ex * ey;
      }
      const D = haa * hbb - hab * hab, da = (hbb * ga - hab * gb) / D, db = (haa * gb - hab * ga) / D;
      a += da; b += db;
      if (Math.abs(da) + Math.abs(db) < 1e-6) break;
    }
    return [Math.max(0, a), Math.max(0, b)];
  }

  async function backtest(races, onStep = async () => {}) {
    const done = races.filter(r => r.done), days = [...new Set(done.map(r => r.day))];
    if (done.length < 120 || days.length < 12) return null;
    const from = Math.floor(days.length * 0.4), step = Math.max(1, Math.ceil((days.length - from) / 12)), P = [];
    for (let d = from; d < days.length; d += step) {
      const f = fit(done, days[d]), last = days[Math.min(days.length, d + step) - 1];
      for (const r of done) {
        if (r.day < days[d] || r.day > last) continue;
        const L = rate(f, r).filter(x => x.run.odds), w = L.findIndex(x => x.run.finish === 1);
        if (L.length < 4 || w < 0 || L.length < r.runners.filter(h => !h.out).length) continue;
        const o = L.map(x => x.run.odds);
        P.push({ day: r.day, pm: winProb(L.map(x => x.mu), L.map(x => x.sd), 2000), pk: market(o), o, w });
      }
      await onStep((d - from + step) / (days.length - from));
    }
    if (P.length < 60) return null;
    const mid = P[Math.floor(P.length / 2)].day, tr = P.filter(r => r.day < mid), te = P.filter(r => r.day >= mid), c = fitBlend(tr);
    te.forEach(r => { r.pb = blend(r.pm, r.pk, c); });
    const ll = k => te.reduce((s, r) => s - Math.log(r[k][r.w]), 0) / te.length;
    const R = rng(3);
    const bet = pick => {
      const per = te.map(r => { const b = pick(r); return { n: b.length, ret: b.includes(r.w) ? r.o[r.w] : 0, hit: b.includes(r.w) ? 1 : 0 }; });
      const sum = (a, k) => a.reduce((s, x) => s + x[k], 0), n = sum(per, 'n');
      if (!n) return { n: 0, roi: null, hit: null, lo: null, hi: null, curve: [] };
      const bs = [];
      for (let i = 0; i < 1000; i++) { let a = 0, b = 0; for (let k = 0; k < per.length; k++) { const x = per[Math.floor(R() * per.length)]; a += x.ret; b += x.n; } bs.push(b ? a / b : 0); }
      bs.sort((x, y) => x - y);
      let cum = 0;
      return { n, roi: sum(per, 'ret') / n, hit: sum(per, 'hit') / per.filter(x => x.n).length, lo: bs[25], hi: bs[974], curve: per.map(x => (cum += x.ret - x.n)) };
    };
    const arg = a => a.indexOf(Math.max(...a));
    return {
      races: te.length, from: dateOf(te[0].day), to: dateOf(te[te.length - 1].day), c, final: fitBlend(P),
      ll: { market: ll('pk'), model: ll('pm'), blend: ll('pb') },
      fav: bet(r => [arg(r.pk)]), top: bet(r => [arg(r.pm)]),
      ev: th => bet(r => r.o.flatMap((o, i) => (r.pb[i] * o >= th ? [i] : [])))
    };
  }

  function corr(a, b) {
    const m = x => x.reduce((s, v) => s + v, 0) / x.length, p = m(a), q = m(b); let xy = 0, xx = 0, yy = 0;
    a.forEach((v, i) => { xy += (v - p) * (b[i] - q); xx += (v - p) ** 2; yy += (b[i] - q) ** 2; });
    return xy / Math.sqrt(xx * yy);
  }

  root.Keiba = { FIELDS, parseCSV, guessMap, buildRaces, sample, fit, rate, winProb, market, blend, calibrate, simulate, tickets, backtest, _fitBlend: fitBlend, corr, rng, normal, dayOf };
  if (typeof module !== 'undefined') module.exports = root.Keiba;
})(typeof self !== 'undefined' ? self : globalThis);

// 画面側。毎朝の予想 data.json・記録 log.json・検証 test.json を読む。シミュレーションは engine.js（Keiba）。
{
  const K = self.Keiba, S = self.RaceSim, $ = i => document.getElementById(i);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pct = (x, d = 1) => (x * 100).toFixed(d) + '%', jd = s => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`, wd = s => '日月火水木金土'[new Date(s + 'T00:00').getDay()];
  const shut = s => { const m = +s.slice(0, -2) * 60 + +s.slice(-2) - 2; return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); }; // ネット投票の締め切り：発走の2分前
  const clock = s => /^\d{3,4}$/.test(s) ? s.replace(/(\d\d)$/, ':$1') : '';
  const GATE = [, ['#fff', '#111'], ['#111', '#fff'], ['#d3122b', '#fff'], ['#1455b8', '#fff'], ['#f3cf1d', '#111'], ['#1c7f3c', '#fff'], ['#ee7d1a', '#111'], ['#f49ab9', '#111']];
  const cap = h => `<span class="f" style="background:${GATE[h.gate]?.[0] || '#fff'};color:${GATE[h.gate]?.[1] || '#111'}">${+h.num}</span>`;
  const KIND = ['馬連', 'ワイド', '馬単', '三連複', '三連単', '複勝'], still = matchMedia('(prefers-reduced-motion:reduce)');
  const st = { view: 'race', key: null, kind: '馬連', how: 'sim', sort: 'no', tsort: 'p', more: false, odds: {}, out: {}, off: {}, tk: {}, ask: {}, hv: '南関', tg: '南関', pace: '', front: 'auto', inn: 'auto', see: {}, open: null, show: 40 };
  let D = null, log = [], test = null, cur = null, anim = 0, horses = null;

  /* ---------- 自信の星（過去の的中率で区切りを決めたもの） ---------- */
  const starOf = r => { const p = Math.max(0, ...r.runners.filter(h => h.p && !h.out).map(h => h.ps)); return [0.25, 0.35, 0.45, 0.6].filter(x => p >= x).length + 1; };
  const stars = n => `<span class="star" role="img" aria-label="自信 5段階の${n}">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  const WORD = ['', '難解', 'やや難解', 'ふつう', '自信あり', 'かなり自信あり'];

  /* ---------- 波乱度：三連複が100倍以上つく見込み。AIの勝率のばらけ方と頭数から出す（式と成績は test.json の ups） ---------- */
  const UW = ['', '堅い', 'やや堅い', 'ふつう', '荒れそう', '大荒れ注意'];
  function upset(r) {
    const p = r.runners.filter(h => h.p && !isOut(r, h)).map(h => h.ps), s = p.reduce((a, b) => a + b, 0), n = p.length; if (n < 5 || !test?.ups) return null;
    const q = p.map(x => x / s), H = -q.reduce((a, x) => a + (x > 0 ? x * Math.log(x) : 0), 0), b = test.ups.b, x = 1 / (1 + Math.exp(-(b[0] + b[1] * H + b[2] * Math.log(n) + b[3] * Math.max(...q))));
    return { p: x, v: [0.08, 0.15, 0.25, 0.35].filter(c => x >= c).length + 1 };
  }

  /* ---------- 競馬場 ---------- */
  const NK = ['大井', '船橋', '川崎', '浦和'], isNK = v => NK.includes(v), CODE = { 大井: 'ooi', 船橋: 'funabashi', 川崎: 'kawasaki', 浦和: 'urawa', 門別: 'monbetsu', 盛岡: 'morioka', 水沢: 'mizusawa', 金沢: 'kanazawa', 笠松: 'kasamatsu', 名古屋: 'nagoya', 園田: 'sonoda', 姫路: 'himeji', 高知: 'kochi', 佐賀: 'saga' };
  // 南関とそれ以外では、AIの重み・展開の係数・過去の成績が別
  const TR = { 馬連: [0.109, 0.971], 馬単: [0.127, 0.913], 三連複: [0.064, 1.02], 三連単: [0.047, 0.982] }, TRO = { 馬連: [0.136, 0.955], 馬単: [0.129, 0.943], 三連複: [0.104, 1.022], 三連単: [0.064, 1.017] };
  let G = null; const setG = v => { G = isNK(v) || !D.o ? { nk: true, stage: D.stage, ab: D.ab, trust: TR, t: test } : { nk: false, stage: D.o.stage, ab: D.o.ab, trust: TRO, t: test.o }; if (D.vs?.[v]) G.stage = D.vs[v]; G.v = test.v?.[v]; };
  const keep = { get: () => { try { return localStorage.getItem('venue'); } catch { return null; } }, set: v => { try { localStorage.setItem('venue', v); } catch { /* 保存できなくても困らない */ } } };

  /* ---------- リアルタイムのオッズ ---------- */
  const REPO = 'taketon0714/nankan-lab'; let live = null;
  // 期待値の補正（TR・TRO）は、AIと市場(オッズ)の信頼度。2026年の結果から推定
  const LK = { 馬連: 'q', ワイド: 'w', 馬単: 'u', 三連複: 't', 三連単: 'x', 複勝: 'p' };
  async function loadLive() {
    let none = false; const get = (u, h) => fetch(u, { cache: 'no-store', headers: h || {} }).then(r => { none = r.status === 404; if (!r.ok) throw Error(r.status); return r.json(); });
    const v = D.races.find(r => r.key === st.key)?.venue, f = CODE[v] + '.json'; if (!v) return;
    let j; try { j = await get(`https://api.github.com/repos/${REPO}/contents/${f}?ref=live`, { Accept: 'application/vnd.github.raw+json' }); }
    catch { try { j = await get(`https://raw.githubusercontent.com/${REPO}/live/${f}?${Date.now()}`); } catch { return drawStamp(!none); } } // その日の発売前や開催のない競馬場は、ファイルがまだない
    if (v !== D.races.find(r => r.key === st.key)?.venue) return; // 読んでいる間に競馬場が変わった
    if (!j || typeof j.r !== 'object') return;
    const fresh = !live || live.t !== j.t; live = j; live.v = v; if (!cur && !st.key) return;
    if (fresh && !(document.activeElement?.matches('input[type=number]'))) calc(true); else drawStamp();
  }
  const liveOf = r => live?.r?.[r.key];
  // 単勝オッズが出そろっているのに1頭だけ無い馬は、取消とみなす
  const gone = (r, h) => { const s = liveOf(r)?.s; return !!s && Object.keys(s).length >= 4 && !(h.num in s); };
  const isOut = (r, h) => { const o = st.out[r.key] || {}; return h.num in o ? o[h.num] : h.out || !!live?.d?.[r.key]?.x?.includes(h.num) || gone(r, h); };
  // 今日の終わったレースから、馬場の偏りと3着以内率を出す
  function today(r) {
    const Q = D.races.filter(x => x.date === r.date && x.venue === r.venue && x.no < r.no && live?.d?.[x.key]?.c?.length === 2 && Object.keys(live.d[x.key].f).length >= 5), B = [], c = [[0, 0], [0, 0], [0, 0], [0, 0]];
    for (const q of Q) {
      const d = live.d[q.key], [o1, o4] = d.c, H = q.runners.filter(h => h.p && d.f[h.num]?.[1] && o1.includes(h.num) && o4.includes(h.num)); if (H.length < 5) continue;
      const n = H.length, k = o4.length - 1, best = Math.min(...H.map(h => d.f[h.num][1])), g = H.map((_, i) => i / (n - 1)), p4 = H.map(h => o4.indexOf(h.num) / k);
      B.push({ s: H.map(h => h.s), g, p1: H.map(h => o1.indexOf(h.num) / (o1.length - 1)), p4, y: H.map(h => -Math.min((d.f[h.num][1] - best) * 1600 / q.dist, 6)) });
      H.forEach((h, i) => [p4[i] <= 0.3, p4[i] >= 0.6, g[i] <= 0.34, g[i] >= 0.66].forEach((t, j) => { if (t) { c[j][1]++; if (d.f[h.num][0] <= 3) c[j][0]++; } }));
    }
    if (!B.length) return null; const b = S.bias(B, G.stage), lim = x => Math.max(-2, Math.min(2, x));
    // 予想に使う強さ：全国22,594レースで試して、弱めに反映すると良くなった（終わったレースが8つ以上で効果がはっきりする）。名古屋だけは逆効果だったので使わない
    const f = B.length < 3 || r.venue === '名古屋' ? 0 : B.length < 8 ? 0.25 : 0.5;
    return { n: B.length, f, use: { front: lim(b.front) * f, inn: lim(b.inn) * f }, front: lim((b.front - 0.2) * 0.5), inn: lim(b.inn * 0.5), rate: c.map(x => x[1] ? x[0] / x[1] : null), going: Q.length ? live.d[Q[Q.length - 1].key].g : '' };
  }
  const setting = k => st[k] === 'auto' ? cur0?.use[k] ?? 0 : +st[k]; let cur0 = null;
  const winOdds = (r, h) => { const o = st.odds[r.key] || {}; return h.num in o ? o[h.num] : liveOf(r)?.s?.[h.num] ?? h.odds; };
  // 発走までの分数（日本時間）と、10分ほど前の単勝オッズ
  const toPost = r => { const c = clock(r.post); return c ? Math.ceil((Date.parse(`${r.date}T${c.padStart(5, '0')}:00+09:00`) - Date.now()) / 6e4) : 0; };
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
  function moved(r, h) {
    const a = live?.h?.[r.key]; if (!a?.length) return ''; const z = a[a.length - 1], b = a.filter(x => mins(z[0]) - mins(x[0]) >= 10).pop() || a[0], gap = mins(z[0]) - mins(b[0]), o = b[1][h.num], n = z[1][h.num];
    if (!o || !n || gap < 2 || (st.odds[r.key] || {})[h.num] !== undefined) return ''; const q = n / o, c = q <= 0.85 ? 'dn' : q >= 1.18 ? 'up' : '';
    return `<small class="mv ${c}">${gap}分前 ${(+o).toFixed(1)}${c === 'dn' ? '<br>買われている' : c === 'up' ? '<br>人気が下降' : ''}</small>`;
  }
  function drawStamp(err) {
    const r = cur?.r, l = r && liveOf(r), left = l ? toPost(r) - 2 : 0, w = !l ? '' : left > 0 ? `<b>締め切り ${shut(r.post)}</b>（あと約${left < 60 ? left + '分' : Math.floor(left / 60) + '時間' + left % 60 + '分'}）` : left > -2 ? '<b>締め切りました</b>' : live.t.slice(11) >= clock(r.post).padStart(5, '0') ? '締め切り後のオッズ' : '発走時刻を過ぎました';
    $('live').innerHTML = l ? `<b>オッズ ${esc(live.t.slice(5).replace('-', '/'))} 時点</b>　${w}　約2分ごとに更新` : err ? 'オッズを読み込めませんでした。少し待つと自動でやり直します。' : (r.key.slice(0, 10) > new Date(Date.now() + 324e5).toISOString().slice(0, 10) ? '前日発売のオッズは公式の配布データに入らないため、レース当日の最初の発走の約1時間前から出ます。それまでは、単勝の欄に自分で入れると期待値が出ます。' : 'このレースのオッズはまだ発売前か、取得前です');
    $('live').className = l ? 'on' : '';
    const f = r && live?.d?.[r.key]?.f, z = f && Object.entries(f).sort((x, y) => x[1][0] - y[1][0]).slice(0, 3); $('done').innerHTML = z?.length ? `<b>結果</b> ${z.map(([n, v]) => `<span class="bk">${v[0]}着 ${cap(r.runners.find(h => h.num === +n) || { num: n })}</span>`).join(' ')}` : '';
  }
  // 組み合わせの確率：シミュレーションの出現回数（少ない目は勝率からの理論値で補う）
  function combos(sim, nums) {
    const n = nums.length, w = sim.win.map(x => (x * sim.m + 1) / (sim.m + n)), v = w.map(x => x ** 0.85), V = v.reduce((x, y) => x + y, 0), A = sim.m * 0.06, o = { 馬連: {}, 馬単: {}, 三連複: {}, 三連単: {} }, add = (t, k, p) => { o[t][k] = (o[t][k] || 0) + p; }, so = x => x.sort((i, j) => i - j).join('-');
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (b !== a) for (let c = 0; c < n; c++) if (c !== a && c !== b) {
      const p = ((sim.T.get(a * 10000 + (b + 1) * 100 + c + 1) || 0) + A * w[a] * v[b] / (V - v[a]) * v[c] / (V - v[a] - v[b])) / (sim.m + A), x = nums[a], y = nums[b], z = nums[c];
      add('馬連', so([x, y]), p); add('馬単', `${x}-${y}`, p); add('三連複', so([x, y, z]), p); add('三連単', `${x}-${y}-${z}`, p);
    }
    return o;
  }
  function fairEV(r, sim, nums) { // 補正後の期待値
    const l = liveOf(r), out = {}; if (!l) return out; const P = combos(sim, nums);
    for (const t in G.trust) {
      const od = l[LK[t]]; if (!od) continue; const K = Object.keys(od).filter(k => P[t][k]); if (K.length < 3) continue;
      const u = K.map(k => G.trust[t][0] * Math.log(P[t][k]) - G.trust[t][1] * Math.log(od[k])), m = Math.max(...u), e = u.map(x => Math.exp(x - m)), S = e.reduce((x, y) => x + y, 0);
      out[t] = Object.fromEntries(K.map((k, i) => [k, { p: e[i] / S, o: od[k], ev: e[i] / S * od[k] }]));
    }
    return out;
  }

  /* ---------- 予想 ---------- */
  const group = r => r.date + '|' + r.venue;
  function pickRace(r) {
    cancelAnimationFrame(anim); $('run').disabled = false; const was = st.key && D.races.find(x => x.key === st.key)?.venue; st.key = r.key; setG(r.venue); drawDays(r); if (live && live.v !== r.venue) live = null; if (was !== r.venue && ready) loadLive();
    $('cards').innerHTML = D.races.filter(x => group(x) === group(r)).sort((x, y) => st.sort === 'star' ? Math.max(...y.runners.map(h => h.ps || 0)) - Math.max(...x.runners.map(h => h.ps || 0)) : st.sort === 'up' ? (upset(y)?.p || 0) - (upset(x)?.p || 0) : x.no - y.no).map(x => { const t = x.runners.filter(h => h.p).sort((a, b) => b.ps - a.ps)[0]; return `<button data-r="${esc(x.key)}" aria-pressed="${x === r}"><span>${x.no}R <span style="font-weight:400">${clock(x.post)}</span></span><span style="justify-self:end">${t ? cap(t) : ''}</span><strong>${t ? pct(t.ps, 0) : ''}</strong><small>${t ? esc(t.horse) : ''}</small><span class="cu">${stars(starOf(x))}${upset(x) ? `<span class="up${upset(x).v >= 4 ? ' hi' : ''}">波乱 ${upset(x).v}</span>` : ''}</span></button>`; }).join('');
    $('title').textContent = `${r.venue} ${r.no}R　${r.dist}m`;
    { const n = starOf(r), s = G.t.stars[n - 1]; $('conf').innerHTML = `${stars(n)} <b>${WORD[n]}</b>　<span>${esc(r.venue)}の過去の★${n}では、1位の馬が${pct((G.v?.s[n - 1] || s).単勝[0], 0)}勝っています</span>`;
      const u = upset(r); $('ups').innerHTML = u ? `<span class="up${u.v >= 4 ? ' hi' : ''}">波乱度 ${u.v}</span> <b>${UW[u.v]}</b>　<span>三連複が100倍以上つく見込み ${pct(u.p, 0)}</span>` : ''; }
    $('cond').textContent = [r.cls, clock(r.post) && `${clock(r.post)}発走（締め切り ${shut(r.post)}）`, r.turn + '回り', r.going && '馬場 ' + r.going, r.runners.length + '頭'].filter(Boolean).join('・');
    calc();
  }
  function calc(quiet) {
    const r = D.races.find(x => x.key === st.key);
    cur0 = today(r);
    const L = r.runners.filter(h => h.p && !isOut(r, h));
    if (L.length < 2) { cur = null; $('list').innerHTML = '<p>2頭以上いないと計算できません。除外を外してください。</p>'; $('tick').innerHTML = ''; $('aska').innerHTML = asked = ''; return; }
    const odds = L.map(h => winOdds(r, h)), full = odds.every(o => o >= 1), nums = L.map(h => h.num);
    const P = S.prep(L.map((h, i) => ({ s: h.s, e: h.e, g: L.length > 1 ? i / (L.length - 1) : 0 })), G.stage), old = develop(P, L.length), V2 = D.sim2?.v?.[r.venue] && L.every(h => h.q2) ? { ...D.sim2.v[r.venue], c: D.sim2.c } : null, P2 = V2 && S.prep2(L, V2), dev = V2 ? develop(P2, L.length, 10000, opt(), V2) : old;
    let sim = dev, sd = null, mu = null;
    if (st.how !== 'sim') {
      const T = L.reduce((s, h) => s + h.p, 0); let p = L.map(h => h.p / T);
      if (st.how === 'mix' && full) p = K.blend(p, K.market(odds), G.ab);
      sd = L.map(h => h.sd); mu = K.calibrate(L.map(h => h.mu), sd, p); sim = K.simulate(mu, sd); sim.win = p;
    }
    const hand = r.runners.some(h => liveOf(r)?.s?.[h.num] && !L.includes(h)); // 市場では走る馬を手で外したとき、期待値は出さない
    const ai = L.reduce((s, h) => s + h.p, 0), fair = full && !hand ? K.blend(L.map(h => h.p / ai), K.market(odds), G.ab) : null, same = quiet && cur?.r === r && cur.L.length === L.length;
    // 期待値：三連単の売れ方も入れた式。まだ三連単が売れていないときは前からの式
    const lo = liveOf(r), vw = sim.win.map(x => (x * sim.m + 0.5) / (sim.m + L.length * 0.5)), VE = full && !hand && lo ? S.value(old.win.map(x => (x * old.m + 0.5) / (old.m + L.length * 0.5)), nums, { ...lo, s: Object.fromEntries(nums.map((n, i) => [n, odds[i]])) }) : null, HQ = L.map(h => ({ num: h.num, rs: h.q?.[0], sty: h.q?.[1], gt: h.q?.[2], r2: h.q?.[3] })), CB = full && !hand && lo ? S.combo(HQ, lo) : null, WV = full && !hand && lo ? S.winv(HQ, { x: lo.x, s: Object.fromEntries(nums.map((n, i) => [n, odds[i]])) }, { front: setting('front'), inn: setting('inn') }) : null, fair2 = WV ? nums.map(n => WV[n].p) : VE?.単勝 ? nums.map(n => VE.単勝[n].p) : fair;
    cur = { r, L, odds, full, fair: fair2, value: WV, buys: [...S.wins(WV), ...S.multi(CB)], P, old, P2, V2, dev, p: sim.win, top3: sim.top3, tk: K.tickets(sim, nums), hand, ev: hand ? {} : { ...fairEV(r, st.how === 'sim' ? old : { T: sim.T, m: sim.m, win: sim.win }, nums), ...(VE ? Object.fromEntries(Object.entries(VE).filter(([t]) => t !== '単勝')) : {}), ...(CB || {}) } };
    drawValue(); drawPick(); drawAsk(); drawFlow(); drawSim(); drawToday(); drawTrend(); drawList(); drawTickets(); drawStamp(); if (!same) stage();
  }
  // 展開シミュレーションを1万回
  const opt = () => ({ z: st.pace === '' ? undefined : +st.pace, front: setting('front'), inn: setting('inn') });
  function develop(P, n, m = 10000, O = opt(), V) {
    const U = K.rng(9), win = Array(n).fill(0), top3 = Array(n).fill(0), lead = Array(n).fill(0), four = Array(n).fill(0), T = new Map(); let fast = 0, slow = 0;
    for (let q = 0; q < m; q++) {
      const { r1, r4, f, z } = V ? S.run2(P, V, U, O) : S.run(P, G.stage, U, O); if (z > 0.6) fast++; else if (z < -0.6) slow++; let a = -1, b = -1, c = -1;
      for (let i = 0; i < n; i++) { if (a < 0 || f[i] > f[a]) { c = b; b = a; a = i; } else if (b < 0 || f[i] > f[b]) { c = b; b = i; } else if (c < 0 || f[i] > f[c]) c = i; four[i] += r4[i]; }
      win[a]++; for (const i of [a, b, c]) if (i >= 0) top3[i]++; lead[r1.indexOf(0)]++;
      const k = a * 10000 + (b + 1) * 100 + c + 1; T.set(k, (T.get(k) || 0) + 1);
    }
    return { m, T, fast: fast / m, slow: slow / m, win: win.map(x => x / m), top3: top3.map(x => x / m), lead: lead.map(x => x / m), four: four.map(x => x / m) };
  }
  function drawFlow() {
    const { L, dev, P } = cur, by = v => L.map((h, i) => i).sort((a, b) => v(a) - v(b)), lead = by(i => -dev.lead[i]), four = by(i => dev.four[i]), win = by(i => -dev.win[i]), one = [...dev.T].sort((a, b) => b[1] - a[1])[0];
    const pc = [['速い', dev.fast], ['ふつう', 1 - dev.fast - dev.slow], ['遅い', dev.slow]], e = L.map(h => h.e), nige = e.filter(x => x < 0.15).length, senko = e.filter(x => x < 0.3).length;
    const pace = [st.pace !== '' ? { '1.3': '速い（指定）', '0': 'ふつう（指定）', '-1.3': '遅い（指定）' }[st.pace] : dev.fast - dev.slow > 0.12 ? '速め' : dev.slow - dev.fast > 0.12 ? '遅め' : '平均くらい', st.pace !== '' ? '' : pc.map(x => x[0] + ' ' + pct(x[1], 0)).join('・')], k = one[0], tri = [Math.floor(k / 1e4), Math.floor(k / 100) % 100 - 1, k % 100 - 1].filter(i => i >= 0);
    const row = a => a.map(i => cap(L[i])).join('');
    $('flow').innerHTML = `<div><small>最初に前へ行きそう</small><p>${row(lead.slice(0, 3))}</p><small>先頭になった割合 ${lead.slice(0, 3).map(i => pct(dev.lead[i], 0)).join('・')}</small></div><div><small>4コーナーで前にいる</small><p>${row(four.slice(0, 4))}</p><small>平均の位置が前の順</small></div><div><small>1着が多い</small><p>${row(win.slice(0, 3))}</p><small>${win.slice(0, 3).map(i => pct(dev.win[i], 0)).join('・')}</small></div><div><small>ペース</small><p class="big">${pace[0]}</p><small>いつも先頭争いをする馬${nige}頭、前めの馬${senko}頭${pace[1] ? '<br>' + pace[1] : ''}</small></div><div><small>一番多かった決着</small><p>${row(tri)}</p><small>1万回のうち${one[1].toLocaleString()}回</small></div>`;
  }
  // シミュレーションだけの予想と買い目：「期待値で買う目」とは混ぜない
  function drawSim() {
    const { r, L, dev, V2, P2, odds } = cur, t = test.sim2, g = t[G.nk ? 'nk' : 'o'];
    if (!V2) { $('simb').innerHTML = '<h3>シミュレーションだけの予想</h3><p class="m">新しいシミュレーションは、次の予想の更新から使います。今は前のシミュレーションで表示しています。</p>'; return; }
    const by = L.map((_, i) => i).sort((a, b) => dev.win[b] - dev.win[a]), nums = L.map(h => h.num), T3 = K.tickets({ T: dev.T, m: dev.m }, nums).三連複.slice(0, 3), mu = L.map((_, i) => i).sort((a, b) => P2.gy[b] - P2.gy[a]).slice(0, 2), l = liveOf(r);
    const B = cur.hand || !l ? null : S.simbuys(dev.T, dev.m, dev.win, nums, { ...l, s: Object.fromEntries(nums.map((n, i) => [n, odds[i]])) }), bk = (k, t, s) => `<span class="bk">${String(k).split('-').map(n => capOf(+n)).join(`<i>${t === '三連単' ? '→' : '-'}</i>`)}<small>${s}</small></span>`, both = B ? new Set(cur.buys.map(x => x.t + x.k)) : null;
    const line = (nm, h, e = '') => `<div class="bt"><b>${nm}</b><div>${h}</div><small>${e}</small></div>`;
    $('simb').innerHTML = `<h3>シミュレーションだけの予想</h3><p class="m">オッズは使わず、1万回走らせた結果だけで出しています。上の「期待値で買う目」とは別々に計算しています。</p>${line('勝つ回数が多い', by.slice(0, 4).map(i => bk(L[i].num, '', pct(dev.win[i], 0))).join(''))}${line('三連複で多い', T3.map(x => bk(x[0], '', pct(x[1]))).join(''))}${line('ムラが大きい', mu.map(i => bk(L[i].num, '', '3着以内 ' + pct(dev.top3[i], 0))).join(''), '好走と大敗の差が大きい馬')}<details><summary>シミュレーションの確率で期待値1以上の目${B ? `（${B.length}点）` : ''}</summary>${cur.hand ? '<p>オッズがついている馬を手で外しているので、出していません。</p>' : !B ? '<p>単勝・三連複・三連単のオッズが出そろうと出ます。</p>' : !B.length ? '<p>ありません。</p>' : ['単勝', '三連複', '三連単'].map(t => { const A = B.filter(x => x.t === t); return A.length ? line(t, A.map(x => bk(x.k, t, `${x.o}倍・期待値${x.ev.toFixed(2)}${both.has(t + x.k) ? '・上にもある' : ''}`)).join(''), A.length + '点') : ''; }).join('')}<p class="m"><b>この目を全部買うと、過去の回収率は${pct(t.all.all.roi, 0)}です（単勝${pct(t.all.s.roi, 0)}、三連複${pct(t.all.t.roi, 0)}、三連単${pct(t.all.x.roi, 0)}）。買い目としてはおすすめしません。</b>${esc(t.from)}の全国${t.all.all.n.toLocaleString()}レースを、毎月それより前のデータだけで学習して計算しました。オッズを見ないシミュレーションの確率は、オッズより外れやすいためです。</p></details><p class="m">${G.nk ? '南関' : '南関以外'}の過去の成績：1位の的中${pct(t.top[G.nk ? 'nk' : 'o'].hit, 0)}、その単勝の回収率${pct(t.top[G.nk ? 'nk' : 'o'].roi, 0)}、三連複の上位3点のどれかが的中${pct(t.top[G.nk ? 'nk' : 'o'].t3, 0)}。</p>`;
  }
  function drawToday() {
    const t = cur0, base = D.trend?.[cur.r.venue]?.base, nm = ['4コーナーで前', '4コーナーで後ろ', '内の馬番', '外の馬番'], d = live?.d?.[cur.r.key], now = d && (d.g || d.w) ? `今の馬場 <b>${esc(d.g || '–')}</b>${d.w ? '・' + esc(d.w) : ''}` : '';
    if (!t || !base) { $('today').innerHTML = now ? `<p>${now}</p><small>今日の前残り・差しの傾向は、1レース終わると出ます。</small>` : '<small>今日の馬場の傾向は、開催が始まって1レース終わると出ます。</small>'; return; }
    const w = (x, a, b) => x >= 0.7 ? 'かなり' + a : x >= 0.3 ? 'やや' + a : x <= -0.7 ? 'かなり' + b : x <= -0.3 ? 'やや' + b : '';
    const say = [w(t.front, '前残り', '差し有利'), w(t.inn, '内有利', '外有利')].filter(Boolean).join('・') || 'はっきりした偏りなし';
    $('today').innerHTML = `<p><b>今日の馬場（${t.n}レース終了）：<span class="say">${say}</span></b>　${now}</p><div class="tr">${nm.map((n, i) => `<span>${n} <b>${t.rate[i] === null ? '–' : pct(t.rate[i], 0)}</b><small>（ふだん${pct(base[i], 0)}）</small></span>`).join('')}</div><small>3着以内に入った割合。強い馬がたまたま前にいた影響は除いて判定しています。${cur.r.venue === '名古屋' ? '名古屋は、反映すると過去の予想が悪くなったので、予想には入れていません。' : !t.f ? '3レース終わると、予想に自動で入ります。' : `予想には${t.f < 0.5 ? '弱く' : '半分の強さで'}入れています。過去の検証では、そのまま強く入れると予想が悪くなり、弱めに入れると少し良くなりました。${t.f < 0.5 ? '8レース終わると、もう少し強く入ります。' : ''}`}上の「前と後ろ」「内と外」で、自分の見立てに変えられます。</small>`;
  }
  function drawTrend() {
    const t = D.trend?.[cur.r.venue]; if (!t || !t.races) { $('trend').innerHTML = ''; return; }
    const nm = ['4コーナーで前', '4コーナーで後ろ', '内の馬番', '外の馬番'], dif = t.now.map((v, i) => v - t.base[i]), say = (a, b, x, y) => dif[a] - dif[b] > 0.06 ? x : dif[a] - dif[b] < -0.06 ? y : '';
    const w = [say(0, 1, 'いつもより前が残っている', 'いつもより後ろが届いている'), say(2, 3, '内の馬番が走っている', '外の馬番が走っている')].filter(Boolean).join('・') || 'いつもと大きな差はない';
    $('trend').innerHTML = `<p><b>${esc(cur.r.venue)}の最近の馬場：${w}</b></p><div class="tr">${nm.map((n, i) => `<span>${n} <b>${pct(t.now[i], 0)}</b><small>（ふだん${pct(t.base[i], 0)}）</small></span>`).join('')}</div><small>${jd(t.days[0])}〜${jd(t.days[t.days.length - 1])}の${+t.days.length}開催日・${+t.races}レースの3着以内率。馬場の傾向は次の日まで続かないことが多いので、予想には自動で入れていません。</small>`;
  }
  const reasons = h => { const m = x => Math.exp(x); return `<div class="why">${(h.why || []).map(([k, v]) => `<span class="${v > 0 ? 'up' : 'dn'}">${esc(k)} <b>×${m(v).toFixed(1)}</b></span>`).join('') || '<small>目立った強みも弱みもありません</small>'}</div>`; };
  const lastRun = h => h.last ? `<b>前走</b> ${esc(h.last.d)} ${h.last.f ? `${+h.last.f}着/${+h.last.n}頭` : ''}${h.last.p ? `（${+h.last.p}番人気）` : ''}${h.last.z ? '・' + esc(h.last.z) : ''}　<span class="${h.last.j > 0 ? 'good' : h.last.j < 0 ? 'bad' : ''}">${esc(h.last.t)}</span>` : '<b>前走</b> 地方競馬での成績なし';
  // 重・不良の日だけ、道悪が苦手な1〜3番人気に印（過去は同じ人気の馬より回収率が低かった。4番人気以下では差がない）
  const wetNow = r => /^(重|不良)$/.test(live?.d?.[r.key]?.g || r.going || '');
  const wetBad = h => { const i = cur.L.indexOf(h); return h.wet && cur.full && i >= 0 && wetNow(cur.r) && cur.odds.filter(o => o < cur.odds[i]).length < 3; };
  const wetTxt = h => `道悪が苦手（3着以内：重・不良 ${h.wet[1]}走で${h.wet[0]}回、良・稍重 ${h.wet[3]}走で${h.wet[2]}回）`;
  const r0 = () => cur.r;
  function drawSkew() {
    const l = liveOf(cur.r), sk = S.skew(l?.s, l?.x), on = Object.keys(sk).length, f = on && Object.keys(l.s).sort((a, b) => l.s[a] - l.s[b])[0], left = on ? toPost(cur.r) : 0;
    $('skew').innerHTML = !on ? '' : `<p><b>単勝と三連単のずれ</b>　${sk[f] < 0.85 ? `<span class="say">1番人気の${+f}番は、三連単ではそれほど買われていません（×${sk[f].toFixed(2)}）</span>` : ''}</p><small>三連単のオッズのほうが勝ち馬を正確に当てているので、それと比べて単勝が割安か割高かを、馬名の下に出しています。過去の単勝の回収率（地方全場11,320レース・締め切り時のオッズ）：割安（×1.15以上・30倍未満）95%、割高（×0.8未満）48%。割安でも100%には届いていません。${left > 30 ? 'まだ発走まで時間があるので、大きく変わります。' : ''}</small>`;
  }
  function drawList() {
    drawSkew();
    const lv = liveOf(r0()), sk = S.skew(lv?.s, lv?.x), tag = h => { const v = sk[h.num], o = lv?.s?.[h.num]; return v === undefined ? '' : S.cheap(v, o) ? `<span class="sk lo">単勝が割安 ×${v.toFixed(2)}</span>` : S.dear(v) ? `<span class="sk hi">単勝が割高 ×${v.toFixed(2)}</span>` : ''; };
    const { r, L, odds, p, top3, dev } = cur, live = new Map(L.map((h, i) => [h.num, i])), mx = Math.max(...p), foc = document.activeElement?.id;
    const ord = [...r.runners].sort((a, b) => (p[live.get(b.num)] ?? -1) - (p[live.get(a.num)] ?? -1));
    $('list').innerHTML = `<div class="r h"><span>馬番</span><span>馬名</span><span>能力</span><span>1着になる確率</span><span>3着以内</span><span>最初に先頭</span><span>単勝オッズ</span><span class="ev" style="font:inherit">期待値</span><span>除外</span></div>` + ord.map(h => {
      const i = live.get(h.num), on = i !== undefined, o = on ? odds[i] : winOdds(r, h);
      return `<div class="r${on ? '' : ' gone'}">${cap(h)}<div><b>${esc(h.horse)}</b><small>${esc(h.jockey)}${h.weight ? ' ' + h.weight + 'kg' : ''}</small>${h.ov?.length ? `<span class="ovr${h.bad ? ' x2' : ''}">${h.bad ? '買われすぎ危険' : '買われすぎ注意'}：${h.ov.map(esc).join('・')}</span>` : ''}${on && wetBad(h) ? `<span class="ovr">買われすぎ注意：${wetTxt(h)}</span>` : ''}${on ? tag(h) : ''}</div>
      <div class="ab">${h.p ? (h.seen ? `<small class="mo">能力 </small>${h.a.toFixed(0)} <small>±${h.as.toFixed(0)}</small>` : '<small>成績データなし</small>') : ''}</div>
      <div class="p">${on ? `<i style="width:${p[i] / mx * 64}%"></i><strong>${pct(p[i])}</strong>` : gone(r, h) ? '取消（オッズなし）' : '除外'}</div><div class="t3">${on ? `<small class="mo">3着以内 </small>${pct(top3[i], 0)}` : ''}</div><div class="ld">${on ? `<small class="mo">先頭 </small>${pct(dev.lead[i], 0)}` : ''}</div>
      <div class="od"><input type="number" id="o${h.num}" data-n="${h.num}" min="1" step="0.1" inputmode="decimal" value="${o ?? ''}" aria-label="${h.num}番の単勝オッズ">${on ? moved(r, h) : ''}</div>
      <div class="ev">${on && cur.fair ? (cur.fair[i] * o).toFixed(2) : '–'}</div><div class="out"><input type="checkbox" id="x${h.num}" data-x="${h.num}" ${on ? '' : 'checked'} aria-label="${h.num}番を除外"></div>${on ? `<details class="read" data-d="${h.num}" ${(st.see[r.key + h.num] ?? ord.indexOf(h) < 3) ? 'open' : ''}><summary>${lastRun(h)}</summary>${reasons(h)}</details>` : ''}</div>`;
    }).join('') + (st.how === 'mix' && !cur.full ? '<p class="m" style="padding-top:8px">全頭のオッズがまだないので、AIの計算だけの勝率です。全頭ぶん入れると混ざります。</p>' : '');
    if (foc && /^[ox]\d+$/.test(foc)) $(foc)?.focus();
  }
  // 期待値で買う目：単勝・三連複・三連単の割に合う目を、点数の上限なしで全部
  function drawValue() {
    const { r, L } = cur, q = test.value, g = G.nk ? q.nk : q.o, B = cur.buys, t0 = cur0, w = (x, a, b) => x >= 0.7 ? 'かなり' + a : x >= 0.3 ? 'やや' + a : x <= -0.7 ? 'かなり' + b : x <= -0.3 ? 'やや' + b : '';
    const bias = st.front !== 'auto' || st.inn !== 'auto' ? '自分で指定' : !t0?.f ? (r.venue === '名古屋' ? '使わない（名古屋）' : '3レース終わると反映') : [w(t0.front, '前残り', '差し有利'), w(t0.inn, '内有利', '外有利')].filter(Boolean).join('・') || '偏りなし';
    const d = cur.dev, pace = st.pace !== '' ? '自分で指定' : d.fast - d.slow > 0.12 ? '速め' : d.slow - d.fast > 0.12 ? '遅め' : '平均くらい';
    const no = !L.every(h => h.q?.length === 4), Q2 = test.multi[G.nk ? 'nk' : 'o'], past = { 単勝: g, 三連複: Q2.t, 三連単: Q2.x };
    const off = st.off[r.key] ||= new Set(), set = a => a.map(n => capOf(n)).join(''), form = (t, A) => { const on = A.filter(x => !off.has(t + x.k)), F = t === '単勝' ? [] : S.forms(on.map(x => x.k), t === '三連単'), i = `<i>${t === '三連単' ? '→' : '-'}</i>`; return A.length < 2 || !F.length ? '' : `<div class="fm">${F.map(f => `<p><em>${f.k}</em><span class="bk">${f.k === 'ボックス' ? set(f.a) : f.k === '1頭軸流し' ? `${set(f.a)}${i}<small>相手</small>${set(f.b)}` : [f.a, f.b, f.c].map(set).join(i)}</span><small>${f.n}点</small></p>`).join('')}</div>`; };
    const row = t => { const A = B.filter(x => x.t === t); return A.length ? `<div class="bt main"><b>${t}</b><div>${form(t, A)}${A.map(x => `<button class="bk pk1" data-off="${t + x.k}" aria-pressed="${!off.has(t + x.k)}">${x.k.split('-').map(n => capOf(+n)).join(`<i>${t === '三連単' ? '→' : '-'}</i>`)}<small>${x.o}倍・期待値${x.ev.toFixed(2)}<br>${(f => f ? (Math.ceil(f * 10 - 1e-6) / 10).toFixed(1) + '倍以上なら買い' : (x.o * 0.7).toFixed(1) + '倍まで下がっても買い')(S.floor(t, x.o, x.ev))}</small></button>`).join('')}</div><small>${A.filter(x => !off.has(t + x.k)).length}点</small></div>` : ''; };
    $('value').innerHTML = `<h3>期待値で買う目</h3><p class="m">${esc(r.venue)}専用の重みで見た馬と騎手の力、今日の馬場（${bias}）、オッズから確率を出し、期待値（確率×オッズ）が1以上の目を、点数の上限なしで全部出しています。オッズは締め切り直前に大きく動くので、買う前に投票サイトの今のオッズを見て、書いてある倍率を下回った目は、押して外してください。まとめ方も自動で変わります。</p>${cur.hand ? '<p>オッズがついている馬を手で外しているので、期待値は出していません。</p>' : no ? '<p>このレースは、予想の材料がまだそろっていません。次の朝の更新で出ます。</p>' : !cur.value ? '<p>単勝・三連複・三連単のオッズが出そろうと、買う目をここに全部出します。</p>' : !B.length ? '<p><b>このレースは見送りです。</b>条件に合う目がありません。オッズが動くと変わります。</p>' : ['単勝', '三連複', '三連単'].map(row).join('')}<p class="m"><b>${G.nk ? '南関' : '南関以外'}の過去の回収率：${Object.entries(past).map(([t, x]) => `${t}${pct(x.roi, 0)}（${pct(x.ci[0], 0)}〜${pct(x.ci[1], 0)}）`).join('、')}。</b>かっこ内は運のぶれの幅です。100%を超えたとは、まだ言い切れません。</p><details><summary>過去の成績と、この買い方にした理由</summary><div class="scroll"><table class="lg"><thead><tr><th>全国</th><th>レース</th><th>1Rの点数</th><th>的中</th><th>回収率</th><th>最長の連敗</th></tr></thead><tbody>${[['単勝', q.all], ['三連複', test.multi.all.t], ['三連単', test.multi.all.x]].map(([t, x]) => `<tr><td>${t}</td><td>${x.n.toLocaleString()}</td><td>${x.pts}</td><td>${pct(x.hit, 0)}</td><td>${pct(x.roi, 0)}</td><td>${x.lose}</td></tr>`).join('')}</tbody></table></div><p class="m">単勝は期待値1以上・100倍未満（${q.from}）、三連複と三連単は期待値1以上・50倍未満（${test.multi.from}）の目を全部買った場合です。それより前のデータだけで式を決めて計算しましたが、オッズの条件は結果を見て決めたので、実際は少し低いと見てください。締め切り時のオッズでの計算なので、早めに買うとさらに悪くなります。</p><p class="m">AIには、勝ち馬を当てることではなく「人気では説明できない部分」を学ばせています。2・3着の力は、1着の力とは別に学ばせています。同じやり方でも馬単は${pct(test.multi.u, 0)}、馬連は${pct(test.multi.q, 0)}だったので入れていません。</p></details>`;
  }
  // 中穴狙い：自動設定のときは毎朝記録した買い目、設定や出走馬を変えたときはその場の計算
  function drawMid(auto) {
    const { r, L, old: dev, odds } = cur, l = liveOf(r), T3 = auto && r.c ? r.c : K.tickets({ T: dev.T, m: dev.m }, L.map(h => h.num)).三連複;
    const m = cur.hand ? null : S.mid(L.map((h, i) => ({ num: h.num, ai: auto ? h.ps : dev.win[i], odds: odds[i], bad: !!h.bad })), T3, l?.t), by = n => L.find(h => h.num === n);
    cur.mid = m; const q = test.mid[G.nk ? 'nk' : 'o'], rng = `${pct(q.ci[0], 0)}〜${pct(q.ci[1], 0)}`;
    if (!G.nk) { $('mid').innerHTML = `<h3>中穴狙い</h3><p>南関以外では、買い目を出していません。</p><p class="m">同じ選び方を南関以外の過去（2026年3〜12月・${q.n.toLocaleString()}レース）に当てはめると、回収率は${pct(q.roi, 0)}（運のぶれの幅は${rng}）でした。南関の${pct(test.mid.nk.roi, 0)}より低いので、買うほど減る見込みです。</p>`; return; }
    const past = `<p class="m">AIの確率が4%以上の目だけを、点数の上限なしで出しています（4%未満は過去の回収率が低いので切っています）。過去（2026年3〜12月・南関の${q.n.toLocaleString()}レース、1レース平均${q.pts}点）：的中 ${pct(q.hit, 0)}（${Math.round(1 / q.hit)}レースに1回）・平均${q.avg}倍・回収率 ${pct(q.roi, 0)}。運のぶれの幅は${rng}で、条件を選んだあとの数字なので、実際はこれより低いと見てください。最長で${q.lose}レース続けて外れています。</p>`;
    $('mid').innerHTML = '<h3>中穴狙い</h3>' + (!m ? '<p class="m">オッズがそろうと、過小評価の馬を含む三連複をここに出します。</p>' : !m.c.length ? '<p>このレースは該当なしです。オッズが動くと変わります。</p>' : `<p class="cut"><b>過小評価の馬</b> ${m.und.map(u => `<span class="bk">${cap(by(u.num))}<small>${esc(by(u.num).horse)}（勝率 AI ${pct(u.ai, 0)}・オッズ ${pct(u.mk, 0)}）</small></span>`).join('')}</p><div class="bt main"><b>三連複</b><div>${m.c.map(x => `<span class="bk">${x.n.map(n => cap(by(n))).join('<i>-</i>')}<small>${x.o}倍</small></span>`).join('')}</div><small>各100円で${m.c.length}点</small></div>`) + (m ? past : '');
  }
  function drawPick() {
    const { r, L } = cur, auto = st.how === 'sim' && st.pace === '' && !setting('front') && !setting('inn');
    drawMid(auto && L.length === r.runners.filter(h => h.p).length); // 取消が出たら、抜いて走らせ直した確率を使う
  }
  /* ---------- 買い目チェック：打った買い目に、今の計算結果で答える ---------- */
  const capOf = n => cap(cur.r.runners.find(h => h.num === +n)), showBet = (t, k) => `<span class="bk">${k.split('-').map(capOf).join(`<i>${self.Ask.ORD(t) ? '→' : '-'}</i>`)}</span>`;
  const tkKey = (t, k) => self.Ask.ORD(t) ? k.replace(/-/g, '→') : k, probIn = (tk, t, k) => tk[t].find(x => String(x[0]) === tkKey(t, k))?.[1] || 0;
  const nice = p => pct(p, p < 0.01 ? 2 : 1), be = p => (1 / p).toFixed(1) + '倍', ul = a => (a = a.filter(Boolean)).length ? `<ul>${a.map(x => `<li>${x}</li>`).join('')}</ul>` : '';
  const RAW = 'オッズが出そろう前なので、AIだけの確率です。過去はAIの見込みほど当たっていないので、割に合うオッズは余裕を見てください。';
  // 速い流れ・遅い流れにしたときの確率（それぞれ4千回）
  const paced = () => cur.pz ||= [1.3, -1.3].map(z => K.tickets(develop(cur.P, cur.L.length, 4000, { ...opt(), z }), cur.L.map(h => h.num)));
  function paceNote(t, k) {
    if (st.pace !== '') return ''; const [f, s] = paced().map(x => probIn(x, t, k)), q = f / (s || 1e-4);
    return Math.max(f, s) < 0.01 ? '' : q >= 1.3 ? `速い流れ向きです（遅いときより${s ? q.toFixed(1) + '倍' : 'ずっと'}出やすい）` : q <= 0.77 ? `遅い流れ向きです（速いときより${f ? (1 / q).toFixed(1) + '倍' : 'ずっと'}出やすい）` : '';
  }
  function look(t, k) { // p=確率 o=オッズ fix=オッズと混ぜて補正した確率か
    const i = cur.L.findIndex(h => h.num === +k), l = liveOf(cur.r)?.[LK[t]];
    if (t === '単勝') return { p: cur.fair ? cur.fair[i] : cur.p[i], o: cur.odds[i], fix: !!cur.fair };
    if (t === '複勝') return { p: cur.L.length > 7 ? cur.top3[i] : cur.tk.馬連.filter(x => x[0].split('-').includes(k)).reduce((s, x) => s + x[1], 0), o: l?.[k] };
    const e = cur.ev[t]?.[k]; return e ? { p: e.p, o: e.o, fix: true } : { p: probIn(cur.tk, t, k), o: l?.[k] };
  }
  // オッズを変えて聞かれたら、補正に使うオッズも変えて確率を出し直す（人気が落ちたぶん、確率も下がる）
  const atOdds = (t, x, o) => { if (!o || !x.fix || !x.o) return x; const q = x.p * (o / x.o) ** -(t === '単勝' ? G.ab[1] : G.trust[t][1]); return { ...x, p: q / (1 - x.p + q) }; };
  const rawRoi = () => pct(G.t.bets.find(b => b.name.startsWith('期待値')).roi, 0);
  function horseNotes(nums, name = true) {
    const l = liveOf(cur.r), sk = S.skew(l?.s, l?.x);
    return nums.flatMap(n => {
      const h = cur.L.find(x => x.num === +n), v = sk[n], a = [];
      if (h.ov?.length) a.push(`買われすぎ${h.bad ? '危険' : '注意'}（${h.ov.map(esc).join('・')}）`);
      if (wetBad(h)) a.push(`買われすぎ注意（${wetTxt(h)}）。頭では割引、三連複の紐なら切るほどではありません`);
      if (v !== undefined && S.dear(v)) a.push('三連単の売れ方と比べて、単勝が割高'); else if (v !== undefined && S.cheap(v, l.s[n])) a.push('三連単の売れ方と比べて、単勝が割安');
      if (!h.seen) a.push('地方での成績データがなく、見積もりが粗い');
      return a.length ? [(name ? `${+n}番 ${esc(h.horse)}：` : '') + a.join('。')] : [];
    });
  }
  function answerBet({ t, k: ks }, given) {
    const wide = /ワイド|複勝/.test(t), why = fix => fix ? '' : `<p class="m">${wide && liveOf(cur.r) ? `${t}はオッズでの補正を用意していないので、AIだけの確率です。` : cur.hand ? 'オッズがついている馬を手で外しているので、AIだけの確率です。' : RAW}</p>`;
    if (ks.length === 1) {
      const k = ks[0], x = atOdds(t, look(t, k), given), o = given || x.o, nums = k.split('-'), head = `<p>${t} ${showBet(t, k)}</p>`;
      if (!x.p) return `${head}<p class="v">1万回走らせて、一度も出ませんでした。</p>${ul(horseNotes(nums))}`;
      const ev = o ? x.p * o : 0, rank = cur.tk[t].findIndex(y => String(y[0]) === tkKey(t, k)) + 1, weak = nums.length === 3 ? cur.L.map((h, i) => [h.num, cur.top3[i]]).filter(y => nums.includes(String(y[0]))).sort((a, b) => a[1] - b[1])[0] : null;
      const verdict = !o ? `${be(x.p)}より高ければ割に合う計算です。` : !x.fix ? (ev >= 1 ? `AIだけの計算では割に合いますが、買う理由にはなりません。過去に、AIだけの計算で割に合うと出た単勝を全部買うと、回収率は${rawRoi()}でした。` : `AIだけの計算でも割に合いません。${be(x.p)}は欲しいところです。`) : !given && cur.buys?.some(b => b.t === t && b.k === k) ? `「期待値で買う目」に入っています。ただし、この買い方の過去の回収率は約${pct(test.value.all.roi, 0)}で、もうかる証拠はまだありません。` : ev >= 1 && o >= 50 && t === '三連複' ? '計算上は割に合いますが、50倍以上なので「期待値で買う目」には入れていません。過去に、期待値1以上で50倍以上の三連複を全部買うと、回収率は73%でした。高い倍率の目は、期待値の数字が当てになりません。' : ev >= 1 && o >= 50 && t === '三連単' ? '計算上は割に合いますが、50倍以上なので「期待値で買う目」には入れていません。高い倍率の目は、期待値の数字が当てになりません。' : ev >= 1 ? '計算上は割に合います。ただし、期待値1以上の目で勝てる証拠はまだありません。' : ev >= 0.9 ? `少し足りません。${be(x.p)}より高くなれば割に合う計算です。` : `割に合いません。${be(x.p)}は欲しいところです。`;
      return `${head}<div class="n"><span>確率<strong>${nice(x.p)}</strong></span><span>割に合うのは<strong>${be(x.p)}〜</strong></span>${o ? `<span>${given ? '入れたオッズ' : 'オッズ'}<strong>${o}倍</strong></span>${x.fix ? `<span>期待値<strong>${ev.toFixed(2)}</strong></span>` : ''}` : ''}</div><p class="v">${verdict}</p>${ul([t !== '複勝' && rank ? `AIの見立てでは、${t}で${rank}番目に出やすい目です` : '', t === '複勝' && cur.L.length <= 7 ? '7頭以下なので、2着までの確率です' : '', paceNote(t, k), weak && weak[1] < 0.35 ? `一番弱いのは${weak[0]}番です（3着以内 ${pct(weak[1], 0)}）` : '', ...horseNotes(nums)])}${why(x.fix)}`;
    }
    const A = ks.map(k => ({ k, ...look(t, k) })).sort((a, b) => b.p - a.p), full = A.every(x => x.o && x.fix), sum = A.reduce((s, x) => s + x.p, 0), good = A.filter(x => x.fix && x.o * x.p >= 1).length, top = [...A].sort((a, b) => b.p * b.o - a.p * a.o)[0];
    const verdict = full ? (good === A.length ? '全部の目が、計算上は割に合います。ただし、勝てる証拠はまだありません。' : good ? `割に合う計算なのは${good}点だけです。残りの${A.length - good}点は、買うほど減る見込みです。` : `割に合う目はありません。一番ましなのは ${showBet(t, top.k)}（期待値${(top.p * top.o).toFixed(2)}）です。`) : !wide && sum ? `同じ額ずつ買うなら、当たったときに平均${(A.length / sum).toFixed(1)}倍より高くつかないと割に合いません。` : '確率と割に合うオッズは次のとおりです。';
    return `<p>${t} ${A.length}点（各100円で${(A.length * 100).toLocaleString()}円）</p><div class="n">${wide ? '' : `<span>どれかが当たる確率<strong>${nice(sum)}</strong></span>`}${full ? `<span>見込みの回収率<strong>${pct(A.reduce((s, x) => s + x.p * x.o, 0) / A.length, 0)}</strong></span>` : ''}</div><p class="v">${verdict}</p>
    <div class="scroll"><table><thead><tr><th>買い目</th><th>確率</th><th>割に合う</th>${A.some(x => x.o) ? '<th>オッズ</th>' : ''}${A.some(x => x.o && x.fix) ? '<th>期待値</th>' : ''}</tr></thead><tbody>${A.slice(0, 12).map(x => `<tr><td>${showBet(t, x.k)}</td><td>${nice(x.p)}</td><td>${x.p ? be(x.p) : '–'}</td>${A.some(y => y.o) ? `<td>${x.o ?? '–'}</td>` : ''}${A.some(y => y.o && y.fix) ? `<td>${x.o && x.fix ? (x.o * x.p).toFixed(2) : '–'}</td>` : ''}</tr>`).join('')}</tbody></table></div>${A.length > 12 ? `<p class="m">表は確率の高い12点だけです。上の数字は${A.length}点ぜんぶの合計です。</p>` : ''}${ul(horseNotes([...new Set(ks.flatMap(k => k.split('-')))].sort((a, b) => a - b)))}${why(full)}`;
  }
  function answerHorse(n, given) {
    const i = cur.L.findIndex(h => h.num === n), h = cur.L[i], w = atOdds('単勝', look('単勝', String(n)), given), o = given || w.o, ai = cur.p[i], mk = cur.full && !cur.hand ? 1 / cur.odds[i] / cur.odds.reduce((s, x) => s + 1 / x, 0) : 0, tri = cur.tk.三連複.find(x => x[0].split('-').includes(String(n))), rk = cur.p.filter(x => x > ai).length + 1;
    const say = mk ? (ai / mk >= 1.3 ? `人気より高く評価しています（オッズが見込む勝率は${nice(mk)}）。` : ai / mk <= 0.77 ? `人気ほどは評価していません（オッズが見込む勝率は${nice(mk)}）。` : `オッズが見込む勝率（${nice(mk)}）と、ほぼ同じ評価です。`) : ai ? `単勝は${be(ai)}より高ければ割に合う計算です。` : '1万回走らせて、一度も勝ちませんでした。';
    return `<p>${cap(h)} <b>${esc(h.horse)}</b>　${esc(h.jockey)}</p><div class="n"><span>AIの勝率<strong>${nice(ai)}</strong>（${rk}番手）</span><span>3着以内<strong>${pct(cur.top3[i], 0)}</strong></span>${o ? `<span>単勝<strong>${o}倍</strong></span>` : ''}${o && w.fix ? `<span>期待値<strong>${(w.p * o).toFixed(2)}</strong></span>` : ''}</div><p class="v">${say}</p>${ul([`最初に先頭に立つ割合 ${pct(cur.dev.lead[i], 0)}`, paceNote('単勝', String(n)), tri ? `入れるなら、三連複で一番出やすいのは ${showBet('三連複', tri[0])}（AIの確率 ${nice(tri[1])}）` : '', lastRun(h).replace(/<\/?b>/g, ''), ...horseNotes([n], false)])}<p class="m">${mk ? '過去は、AIとオッズの見立てが違うとき、オッズのほうが正確でした。' : RAW}</p>`;
  }
  function answer(q) {
    const { r, L, dev } = cur, a = self.Ask.parse(q, r.runners);
    if (a.race && a.race !== r.no) return `<p>この開催日に${a.race}Rは見つかりません。</p>`;
    if (a.say !== undefined) return `<p>${a.say ? esc(a.say) : '買い目か馬番を入れてください。「馬連 3-5」「三連複 1,3,5,8 ボックス」「7番はどう？」のように聞けます。'}</p>`;
    const used = a.bets ? a.bets.flatMap(b => b.k.flatMap(k => k.split('-').map(Number))) : a.nums || [], off = [...new Set(used)].filter(n => !L.some(h => h.num === n));
    if (off.length) return `<p>${off.join('番、')}番は、取消か除外になっています。</p>`;
    if (a.bets) return a.bets.map(b => answerBet(b, a.odds)).join('');
    if (a.ask === '馬') return answerHorse(a.nums[0], a.odds);
    if (a.ask === '比較') {
      const A = a.nums.map(n => { const i = L.findIndex(h => h.num === n), w = look('単勝', String(n)); return { h: L[i], p: cur.p[i], t: cur.top3[i], ev: w.fix ? w.p * w.o : 0 }; }).sort((x, y) => y.p - x.p), e = [...A].sort((x, y) => y.ev - x.ev)[0];
      return `<p class="v">勝つ確率は${A[0].h.num}番が上です。${e.ev ? `期待値${e === A[0] ? 'も' : 'は'}${e.h.num}番が上です。` : ''}</p><div class="scroll"><table><thead><tr><th>馬</th><th>勝率</th><th>3着以内</th>${e.ev ? '<th>期待値</th>' : ''}</tr></thead><tbody>${A.map(x => `<tr><td>${cap(x.h)} ${esc(x.h.horse)}</td><td>${nice(x.p)}</td><td>${pct(x.t, 0)}</td>${e.ev ? `<td>${x.ev ? x.ev.toFixed(2) : '–'}</td>` : ''}</tr>`).join('')}</tbody></table></div>${ul(horseNotes(a.nums))}`;
    }
    if (a.ask === '穴' && !G.nk) { const M = cur.full && !cur.hand ? K.market(cur.odds) : null, U = M ? L.map((h, i) => [h, cur.p[i], M[i], cur.odds.filter(o => o < cur.odds[i]).length]).filter(x => x[3] >= 2 && x[1] >= 0.05 && x[1] / x[2] >= 1.3 && !x[0].bad) : []; return !M ? '<p>オッズが出そろうと、AIが人気より高く見ている穴馬を答えられます。</p>' : !U.length ? '<p>このレースには、条件に合う穴馬はいません。</p>' : `<p class="v">${U.map(x => `${cap(x[0])} ${esc(x[0].horse)}（AI ${nice(x[1])}、オッズ ${nice(x[2])}）`).join('、')}</p><p>人気よりAIの評価が高い馬です。ただし、南関以外でこういう馬を含む三連複を買うと、過去の回収率は${pct(test.mid.o.roi, 0)}でした。</p>`; }
    if (a.ask === '穴') return !cur.mid ? '<p>オッズが出そろうと、AIが人気より高く見ている穴馬を答えられます。</p>' : !cur.mid.c.length ? '<p>このレースには、条件に合う穴馬はいません。</p>' : `<p class="v">${cur.mid.und.map(u => `${capOf(u.num)} ${esc(L.find(h => h.num === u.num).horse)}`).join('、')}</p><p>人気よりAIの評価が高い馬です。買い目は上の「中穴狙い」に${cur.mid.c.length}点あります。</p>`;
    if (a.ask === '危険') {
      const N = horseNotes(L.map((h, i) => [h.num, cur.full ? cur.odds[i] : -cur.p[i]]).sort((x, y) => x[1] - y[1]).slice(0, 6).map(x => x[0])).filter(x => /買われすぎ|割高/.test(x)), top = cur.full ? '人気の上位6頭' : 'AIの上位6頭';
      return N.length ? `<p class="v">${top}で、気をつけたい馬</p>${ul(N)}` : `<p>${top}に、買われすぎの印がついた馬はいません。</p>`;
    }
    if (a.ask === '波乱') { const u = upset(r); if (!u) return '<p>頭数が少ないので、波乱度は出していません。</p>'; const s = test.ups.t[u.v - 1]; return `<p class="v">波乱度は${u.v}（${UW[u.v]}）です。三連複が100倍以上つく見込みは${pct(u.p, 0)}です。</p>${ul([`過去の波乱度${u.v}のレースでは、100倍以上が${pct(s.man, 0)}、三連複の配当の真ん中は${s.med.toLocaleString()}円でした`, `単勝10倍以上の馬が勝ったのは${pct(s.ana, 0)}`])}<p class="m">荒れやすいレースほどもうかる、という傾向は確かめられていません。</p>`; }
    if (a.ask === '展開') {
      const i = dev.lead.indexOf(Math.max(...dev.lead)), [f, s] = paced().map(x => n => probIn(x, '単勝', String(n))), g = L.map(h => [h.num, f(h.num) - s(h.num)]).sort((x, y) => y[1] - x[1]), up = g[0], dn = g[g.length - 1];
      return `<p class="v">先頭に立ちそうなのは${L[i].num}番です（${pct(dev.lead[i], 0)}）。</p>${ul([`ペースは、速い${pct(dev.fast, 0)}、ふつう${pct(1 - dev.fast - dev.slow, 0)}、遅い${pct(dev.slow, 0)}`, up[1] > 0.01 ? `速い流れで勝率が上がるのは${up[0]}番（遅いと${nice(s(up[0]))}、速いと${nice(f(up[0]))}）` : '', dn[1] < -0.01 ? `遅い流れで勝率が上がるのは${dn[0]}番（速いと${nice(f(dn[0]))}、遅いと${nice(s(dn[0]))}）` : ''])}`;
    }
    const n = starOf(r); return `<p class="v">${n >= 4 ? '自信ありのレースです。' : n === 3 ? '自信はふつうです。' : '当たりにくいレースです。'}</p><p>買い目は、${cur.buys?.length ? `上の「期待値で買う目」に${cur.buys.length}点出しています。` : cur.value ? 'このレースは、期待値の条件に合う目がありません。' : 'オッズが出そろうと「期待値で買う目」に出ます。'}気になる目をここに入れると、割に合うかを答えます。</p>`;
  }
  function drawAsk() {
    const Q = st.ask[cur.r.key] || [], w = cur.L.map((h, i) => [h.num, cur.p[i]]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    $('askx').innerHTML = [`${w[0]}番はどう？`, `馬連 ${w[0]}-${w[1]}`, `三連複 ${w.slice(0, 4).join(',')} ボックス`, '穴は？', '展開は？'].map(x => `<button type="button" data-q="${x}">${x}</button>`).join('');
    const html = Q.map(q => `<div class="qa"><p class="q">${esc(q)}</p><div class="a">${answer(q)}</div></div>`).join(''); if (asked !== html) $('aska').innerHTML = asked = html;
  }
  let asked = '';
  function askNow(q) {
    q = q.trim().slice(0, 80); if (!q || !cur) return;
    const no = self.Ask.parse(q, []).race, x = no && D.races.find(y => group(y) === group(cur.r) && y.no === no); if (x && x !== cur.r) pickRace(x); // 「9Rの4番は」なら9Rに切り替える
    if (!cur) return; const k = cur.r.key; st.ask[k] = [q, ...(st.ask[k] || []).filter(y => y !== q)].slice(0, 5); drawAsk();
  }
  function drawTickets() {
    const tk = st.tk[st.key] || {}, E = cur.ev[st.kind], l = liveOf(cur.r)?.[LK[st.kind]], norm = k => String(k).replace(/→/g, '-');
    $('kinds').innerHTML = KIND.map(k => `<button data-k="${k}" aria-pressed="${k === st.kind}">${k}</button>`).join('');
    const byEV = st.tsort === 'ev' && E, all = byEV ? Object.entries(E).sort((a, b) => b[1].ev - a[1].ev).map(([k, x]) => [/単/.test(st.kind) ? k.replace(/-/g, '→') : k, x.p]) : cur.tk[st.kind];
    $('look').innerHTML = E ? `<small>${st.kind === '三連複' || st.kind === '三連単' ? st.kind === '三連複' ? 'オッズが50倍以上の目は、期待値の数字が当てになりません。買う目は、上の「期待値で買う目」にまとめています。' : 'オッズが50倍以上の目は、期待値の数字が当てになりません。買う目は、上の「期待値で買う目」にまとめています。' : '期待値1以上に見えても、オッズが高い目ほど数字が当てになりません。買う目は、上の「期待値で買う目」にまとめています。'}</small>` : cur.hand ? '<small>オッズがついている馬を手で外しているので、期待値は出していません。</small>' : '<small>オッズが出ると、期待値を出します。</small>';
    const head = '<div class="t m"><span>買い目</span><span>確率</span><span>損益分岐</span><span>今のオッズ</span><span>期待値</span></div>';
    const row = ([k, p]) => { const id = st.kind + k, x = E?.[norm(k)], q = x ? x.p : p, o = tk[id] ?? x?.o ?? l?.[norm(k)], ev = x ? (o * q) : null; return `<div class="t${ev >= 1 ? ' hot' : ''}"><b>${k}</b><span>${pct(q, q < 0.01 ? 2 : 1)}</span><span>${(1 / q).toFixed(1)}</span><input type="number" min="1" step="0.1" inputmode="decimal" data-t="${id}" data-p="${x ? q : ''}" value="${o ?? ''}" aria-label="${st.kind} ${k} のオッズ"><b>${ev ? ev.toFixed(2) : '–'}</b></div>`; };
    const a = all.slice(0, st.more ? 60 : 12), m = Math.ceil(a.length / 2);
    $('tick').innerHTML = `<div>${head}${a.slice(0, m).map(row).join('')}</div><div>${head}${a.slice(m).map(row).join('')}</div>`; $('tmore').textContent = st.more ? '少なく見る' : 'もっと見る';
    $('tnote').textContent = E ? '確率と期待値は、AIとオッズを過去の実績に合わせて混ぜた「補正後」の数字です。' : /ワイド|複勝/.test(st.kind) ? 'ワイドと複勝は、期待値の補正をまだ用意していないので、確率とオッズだけ出します。' : 'オッズがまだないので、シミュレーションで出た割合です。';
  }

  /* ---------- コースの絵とアニメーション ---------- */
  const X0 = 190, X1 = 810, CY = 165, RY = 92, LAP = { 大井: 1600, 船橋: 1400, 川崎: 1200, 浦和: 1200, 門別: 1600, 盛岡: 1600, 水沢: 1200, 金沢: 1200, 笠松: 1100, 名古屋: 1180, 園田: 1051, 姫路: 1200, 高知: 1100, 佐賀: 1100 };
  const straight = X1 - X0, arc = Math.PI * RY, per = 2 * (straight + arc);
  // s: ゴールまで残り何周か（0=ゴール）。左回りの向きで作り、右回りは左右反転
  function pos(left, off, flip) {
    let d = (((-left % 1) + 1) % 1) * per, x, y; const goal = straight * 0.86, R = RY + off;
    d = (d + goal) % per;
    if (d < straight) { x = X0 + d; y = CY + R; }
    else if (d < straight + arc) { const a = (d - straight) / RY; x = X1 + R * Math.sin(a); y = CY + R * Math.cos(a); }
    else if (d < 2 * straight + arc) { x = X1 - (d - straight - arc); y = CY - R; }
    else { const a = (d - 2 * straight - arc) / RY; x = X0 - R * Math.sin(a); y = CY - R * Math.cos(a); }
    return [flip ? 1000 - x : x, y];
  }
  const ring = (r, a) => `<rect x="${X0 - r}" y="${CY - r}" width="${straight + 2 * r}" height="${2 * r}" rx="${r}" ${a}/>`;
  function stage() {
    const { r, L } = cur, flip = r.turn.includes('右'), gx = flip ? 1000 - (X0 + straight * 0.86) : X0 + straight * 0.86;
    $('oval').innerHTML = ring(152, 'fill="var(--sand2)"') + ring(150, 'fill="none" stroke="#fff" stroke-width="4"') + ring(100, 'fill="none" stroke="#0000" ') + ring(74, 'fill="var(--turf)" stroke="#fff" stroke-width="4"') +
      `<ellipse cx="500" cy="${CY + 4}" rx="150" ry="30" fill="light-dark(#8cc3d8,#27495a)"/><path d="M400 ${CY - 2}q50 -9 100 0t90 0" fill="none" stroke="#fff8" stroke-width="3"/>` +
      `<line x1="${gx}" x2="${gx}" y1="${CY + 76}" y2="${CY + 150}" stroke="#fff" stroke-width="5"/><line x1="${gx}" x2="${gx}" y1="${CY + 76}" y2="${CY + 150}" stroke="var(--red)" stroke-width="5" stroke-dasharray="8 8"/><text x="${gx}" y="${CY + 62}" text-anchor="middle" font-size="22" font-weight="900" fill="#fff">ゴール</text>` +
      `<text x="500" y="${CY - 42}" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" id="left"></text>` +
      L.map((x, i) => { const [b, c] = GATE[x.gate] || GATE[1]; return `<g id="h${i}"><ellipse cx="3" cy="13" rx="15" ry="5" fill="#0004"/><circle r="15" fill="${b}" stroke="#2a1d10" stroke-width="2"/><text y="6.5" text-anchor="middle" font-size="18" font-weight="900" fill="${c}">${x.num}</text></g>`; }).join('');
    const o = oneRace(1); place(o, 0.9);
    $('res').innerHTML = '<span class="m">ボタンを押すと、1万回のうちの1回を再現します。毎回結果が変わります（馬どうしの差は見やすく広げています）。</span>';
  }
  function oneRace(seed) { // 展開シミュレーションの1回分
    const { r, L, P, P2, V2 } = cur, x = V2 ? S.run2(P2, V2, K.rng(seed), opt()) : S.run(P, G.stage, K.rng(seed), opt()), best = Math.max(...x.f), gap = x.f.map(v => (best - v) * r.dist / 1600);
    return { gap, order: gap.map((_, i) => i).sort((a, b) => gap[a] - gap[b]), r1: x.r1, r4: x.r4, lane: L.map((_, i) => i) };
  }
  function place(o, t) { // t: 先頭の進み具合。後ろとの差は 1コーナー→4コーナー→ゴールの順につなぐ
    const { r, L } = cur, lap = LAP[r.venue] || 1400, flip = r.turn.includes('右'), n = L.length, len = 8 * n, ez = x => x * x * (3 - 2 * x);
    L.forEach((h, i) => {
      const a = o.r1[i] * len, b = o.r4[i] * len, c = o.gap[i] * 32, off = t < 0.22 ? a * ez(t / 0.22) : t < 0.72 ? a + (b - a) * ez((t - 0.22) / 0.5) : t < 1 ? b + (c - b) * ez((t - 0.72) / 0.28) : c;
      const q = t - off / r.dist, [x, y] = pos((1 - q) * r.dist / lap, -8 + (o.lane[i] + 0.5) * 60 / n, flip);
      $('h' + i).setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    });
    $('left').textContent = t < 1 ? `残り ${Math.max(0, Math.round((1 - t) * r.dist / 10) * 10)}m` : '';
  }
  function runOne() {
    if (!cur) return;
    cancelAnimationFrame(anim); stage();
    const o = oneRace((Math.random() * 2 ** 31) | 0), end = 1.06, T = 14000;
    const fin = () => { $('run').disabled = false; $('res').innerHTML = o.order.slice(0, 5).map((i, k) => `<span>${k + 1}着 ${cap(cur.L[i])}${k ? `<small style="color:inherit">${(o.gap[i] - o.gap[o.order[k - 1]]).toFixed(1)}秒差</small>` : esc(cur.L[i].horse)}</span>`).join(''); };
    if (still.matches) { place(o, end); return fin(); }
    $('run').disabled = true; $('res').innerHTML = '';
    let t0 = 0; const step = ts => { t0 ||= ts; const t = Math.min(end, (ts - t0) / T); place(o, t); if (t < end) anim = requestAnimationFrame(step); else fin(); };
    anim = requestAnimationFrame(step);
  }

  /* ---------- 能力 ---------- */
  async function loadHorses() { if (horses) return; horses = []; $('hl').innerHTML = '<p style="padding:16px 0">馬の一覧を読み込んでいます…</p>'; try { const r = await fetch('horses.json', { cache: 'no-cache' }); if (!r.ok) throw Error(r.status); horses = await r.json(); } catch { horses = null; $('hl').innerHTML = '<p style="padding:16px 0">馬の一覧を読み込めませんでした。もう一度「能力」を開いてください。</p>'; return; } drawHorses(); }
  function drawHorses() {
    if (!horses?.length) return;
    const q = $('q').value.trim(), k = $('sort').value, val = { ab: h => h.a, n: h => h.c, last: h => K.dayOf(h.r[h.r.length - 1][0]) }[k];
    const at = st.hv === '全国' ? () => true : st.hv === '南関' ? h => NK.some(v => v in h.v) : h => st.hv in h.v, all = horses.filter(h => at(h) && h.n.includes(q)).sort((a, b) => val(b) - val(a) || b.a - a.a), x = v => Math.max(0, Math.min(100, (v - 15) / 70 * 100)), id = h => h.n + h.b;
    $('hl').innerHTML = `<div class="hr h"><span></span><span>馬名</span><span>低い ← 能力 → 高い</span><span>能力</span><span>走数</span></div>` + (all.slice(0, st.show).map((h, i) => `<button class="hr" data-h="${esc(id(h))}" aria-expanded="${st.open === id(h)}"><span class="m">${i + 1}</span><b>${esc(h.n)}</b><span class="rng"><i style="left:${x(h.a - 2 * h.s)}%;width:${x(h.a + 2 * h.s) - x(h.a - 2 * h.s)}%"></i><u style="left:${x(h.a)}%"></u></span><b>${h.a.toFixed(1)}</b><span>${h.c}</span></button>${st.open === id(h) ? detail(h) : ''}`).join('') || '<p style="padding:16px 0">見つかりません。最近150日以内に地方で走った馬だけを載せています。競馬場を「全国」にすると、全部の馬から探せます。</p>');
    $('more').hidden = all.length <= st.show;
  }
  const tm = t => t ? Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0') : '–';
  function detail(h) {
    return `<div class="dt"><p><b>競馬場との相性</b>　${Object.entries(h.v).map(([v, a]) => `${esc(v)} ${a >= 0 ? '+' : ''}${a.toFixed(1)}`).join('　')}</p><div class="scroll"><table><thead><tr><th>最近のレース</th><th>距離</th><th>馬場</th><th>着順</th><th>タイム</th><th>人気</th></tr></thead><tbody>${[...h.r].reverse().map(([d, v, no, dist, g, f, n, t, pop]) => `<tr><td>${esc(d.slice(2).replace(/-/g, '/'))} ${esc(v)}${+no}R</td><td>${+dist}m</td><td>${esc(g)}</td><td><b>${+f}着</b>/${+n}</td><td>${tm(t)}</td><td>${pop ?? '–'}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  /* ---------- 検証 ---------- */
  function bets() {
    const nk = st.tg === '南関', lg = log.filter(r => isNK(r.k.split('|')[1]) === nk), R = lg.filter(r => r.r), row = (nm, t, S) => { const n = S.reduce((s, r) => s + r.r[t][0], 0), g = S.reduce((s, r) => s + r.r[t][1], 0), h = S.filter(r => r.r[t][1] > 0).length; return `<tr><td>${nm}</td><td>${S.length}</td><td>${S.length ? pct(h / S.length, 0) : '–'}</td><td>${n ? (g - n >= 0 ? '+' : '−') + Math.abs(g - n).toLocaleString() + '円' : '–'}</td><td><b>${n ? pct(g / n, 0) : '–'}</b></td></tr>`; }, H = R.filter(r => r.s[0][1] >= 0.45);
    return `<div class="scroll"><table class="lg"><thead><tr><th>買い方（1点100円）</th><th>レース</th><th>的中</th><th>収支</th><th>回収率</th></tr></thead><tbody>${nk ? row('中穴狙い（三連複・条件に合う目を全部）', 'm', lg.filter(r => r.r?.m)) : ''}${row('期待値で買う目（単勝）', 'f', lg.filter(r => r.r?.f))}${row('期待値で買う目（三連複）', 'y', lg.filter(r => r.r?.y))}${row('期待値で買う目（三連単）', 'z', lg.filter(r => r.r?.z))}${row('参考：三連複の200倍以上（買い目には入れていない）', 'h', lg.filter(r => r.r?.h))}${row('比較：前の期待値の式（単勝・馬単・馬連）', 'e', lg.filter(r => r.r?.e))}${row('シミュレーションだけの買い目（単勝・三連複・三連単）', 'i', lg.filter(r => r.r?.i))}${row('単勝が割安な馬の単勝', 'v', lg.filter(r => r.r?.v))}${row('比較：★4以上の三連複1点', 't', H)}${row('比較：三連複1点（全レース）', 't', R)}${row('比較：馬単1点（全レース）', 'u', R)}${row('比較：三連単3点（全レース）', 'x', R)}</tbody></table></div><p class="m">翌朝に自動で答え合わせします。「比較」は、AIの一番出やすい目を機械的に買った場合の成績で、おすすめの買い方ではありません。「期待値で買う目」と「単勝が割安な馬」は、朝の予想と締め切り時のオッズで決めます（今日の馬場の反映は入りません）。${nk ? '「中穴狙い」は、朝の予想と締め切り時のオッズから決めた目で数えます。' : ''}${R.length < 300 ? 'レース数が少ないうちは、運で大きくぶれます。' : ''}</p>`;
  }
  function drawTest() {
    const nk = st.tg === '南関', t = nk ? test : test.o, g = v => Math.exp(-v), x = v => Math.min(100, Math.max(0, v / 1.5 * 100)), best = t.ll.blend < t.ll.market && t.gain > 2 * t.se;
    $('verdict').textContent = best ? 'AIを混ぜると、オッズだけの予想より当たった' : 'まだ、オッズだけの予想に勝てていない';
    $('vsub').textContent = `${t.from}〜${t.to}の${nk ? '南関' : '南関以外の'}${t.races.toLocaleString()}レースを、それぞれ事前のデータだけで予想した結果です。この期間は、AIの調整には使っていません。`;
    const top = r => r.s ? r.s[0] : [r.n[0], r.p[0]], ans = log.filter(r => r.w && isNK(r.k.split('|')[1]) === nk), hit = ans.filter(r => r.w[top(r)[0]]), ret = hit.reduce((s, r) => s + r.w[top(r)[0]], 0);
    $('tb').innerHTML = `<div class="tabs"><button data-g="南関" aria-pressed="${nk}">南関</button><button data-g="他" aria-pressed="${!nk}">南関以外</button></div><h3 style="margin-top:12px">毎朝出した予想の成績</h3><div class="sc"><div><small>結果が出たレース</small><strong>${ans.length}</strong></div><div><small>1位の的中</small><strong>${ans.length ? pct(hit.length / ans.length, 0) : '–'}</strong></div><div><small>単勝の回収率</small><strong>${ans.length ? (ret / ans.length).toFixed(0) + '%' : '–'}</strong></div></div><p class="m">${ans.length ? `発走前に記録した予想だけを数えています。${ans.length < 500 ? '500レースくらいたまるまでは、運のぶれが大きい数字です。' : ''}` : '発走前に記録した予想だけを数えます。最初の結果は翌朝に出ます。'}</p>
    ${ans.length ? `<div class="scroll"><table class="lg"><thead><tr><th>最近の結果</th><th>予想1位</th><th>確率</th><th>勝ち馬</th><th>払戻</th></tr></thead><tbody>${ans.slice(-12).reverse().map(r => { const [d, v, no] = r.k.split('|'), w = Object.entries(r.w); return `<tr><td>${jd(d)} ${esc(v)}${+no}R</td><td>${+top(r)[0]}番</td><td>${pct(top(r)[1], 0)}</td><td>${r.w[top(r)[0]] ? '<b style="color:var(--red)">的中</b>' : w.map(a => +a[0] + '番').join('・')}</td><td>${w.map(a => (+a[1]).toLocaleString() + '円').join('・')}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
    <h3 style="margin-top:34px">買い目の成績（これからの記録）</h3>${bets()}
    <h3 style="margin-top:34px">星ごとの的中率</h3><p class="m">${esc(t.starsFrom)}の${t.stars.reduce((s, x) => s + x.n, 0).toLocaleString()}レースを、毎月それより前のデータだけで予想した結果です。</p><div class="scroll"><table class="lg"><thead><tr><th>自信</th><th>レース数</th><th>単勝1点</th><th>馬単1点</th><th>三連複1点</th><th>三連単3点</th></tr></thead><tbody>${[...t.stars].reverse().map(s => `<tr><td>${stars(s.star)}</td><td>${s.n.toLocaleString()}<br><small>${pct(s.share, 0)}</small></td>${['単勝', '馬単', '三連複', '三連単'].map(k => `<td><b>${pct(s[k][0], 0)}</b><br><small>回収 ${pct(s[k][1], 0)}</small></td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="m">太字が的中率です。星は「当たりやすさ」で、「もうかりやすさ」ではありません。どの星でも、回収率は100%に届いていません。</p>
    ${t.ven ? `<h3 style="margin-top:34px">競馬場ごとの成績</h3><p class="m">同じ期間の全レースを、AIの1位や一番出やすい目で買ったときの成績です。</p><div class="scroll"><table class="lg"><thead><tr><th>競馬場</th><th>レース数</th><th>単勝1点</th><th>馬単1点</th><th>三連複1点</th><th>三連単3点</th></tr></thead><tbody>${[...t.ven].sort((a, b) => b.単勝[1] - a.単勝[1]).map(s => `<tr><td>${esc(s.v)}</td><td>${s.n.toLocaleString()}</td>${['単勝', '馬単', '三連複', '三連単'].map(k => `<td><b>${pct(s[k][0], 0)}</b><br><small>回収 ${pct(s[k][1], 0)}</small></td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
    <h3 style="margin-top:34px">波乱度と、実際に荒れた割合</h3><p class="m">${esc(test.ups.from)}の${test.ups.races.toLocaleString()}レース（全国）です。式を作るときに使っていない期間で確かめました。</p><div class="scroll"><table class="lg"><thead><tr><th>波乱度</th><th>レース数</th><th>三連複100倍以上</th><th>三連複の真ん中の配当</th><th>単勝10倍以上が勝利</th></tr></thead><tbody>${test.ups.t.map(s => `<tr><td>${s.v}　${UW[s.v]}</td><td>${s.n.toLocaleString()}</td><td><b>${pct(s.man, 0)}</b></td><td>${s.med.toLocaleString()}円</td><td>${pct(s.ana, 0)}</td></tr>`).join('')}</tbody></table></div><p class="m">波乱度は、AIの勝率のばらけ方と頭数から出しています。オッズは使っていないので、朝から見られます。荒れやすいレースほど回収率が高い、という傾向は確かめられていません。</p>
    <h3 style="margin-top:34px">買われすぎの馬（競馬場ごと）</h3><p class="m">同じ競馬場で同じ人気だった馬と比べた、単勝の回収率の差です。マイナスが大きいほど、人気ほど走っていません。太字の条件だけを、その競馬場で印として使います。</p><div class="scroll"><table class="lg"><thead><tr><th>競馬場</th>${test.overT.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${t.over.map(([v, ...c]) => `<tr><td>${esc(v)}</td>${c.map(x => `<td>${!x ? '–' : `${x[1] ? '<b style="color:var(--warn)">' : ''}${x[0] > 0 ? '+' : x[0] < 0 ? '−' : ''}${Math.abs(x[0] * 100).toFixed(0)}${x[1] ? '</b>' : ''}`}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="m">2023年10月〜2026年12月。前半と後半の両方でマイナスで、差が誤差の1.5倍以上のものだけを使っています。重・不良の日は、道悪が苦手な1〜3番人気の馬にも印を出します（過去の単勝の回収率70%、同じ人気の平均は77%）。「2つ以上」が太字の競馬場では、条件が2つ以上重なった馬を買い目から外します。たくさんの条件を調べているので、たまたま残ったものも混ざっている可能性があります。</p>
    ${!t.stage ? '' : `<h3 style="margin-top:34px">展開シミュレーションの実力</h3><div class="sc"><div><small>1位の的中</small><strong>${pct(t.stage.hit, 0)}</strong></div><div><small>単勝の回収率</small><strong>${pct(t.stage.roi, 0)}</strong></div><div><small>最初に先頭の馬を的中</small><strong>${pct(t.stage.lead, 0)}</strong></div></div><p class="m">1位の馬の成績です。最初に先頭へ立つ馬は、適当に選ぶと${pct(t.stage.leadRnd, 0)}しか当たりません。</p>`}
    <h3 style="margin-top:34px">過去レースでの検証：勝ち馬につけていた確率（平均）</h3><div class="sc">${[['オッズだけ', t.ll.market], ['AIだけ', t.ll.model], ['両方まぜる', t.ll.blend]].map(([n, v]) => `<div><small>${n}</small><strong>${pct(g(v))}</strong></div>`).join('')}</div><p class="m">高いほど良い予想です。全頭を同じ確率にすると約${nk ? 9 : 10}%になります。（対数尤度の幾何平均）</p>
    <h3 style="margin-top:34px">AIの「◯%」は本当か</h3><div class="led">${t.cal.map(c => `<div class="st"><div><b>AIが約${pct(c.p, 0)}と言った馬</b><br><small>${c.n.toLocaleString()}頭・実際に勝ったのは <b>${pct(c.a, 0)}</b></small></div><div class="ax"><i style="left:0;width:${c.a * 100 / .6}%"></i><u style="left:${c.p * 100 / .6}%"></u></div></div>`).join('')}</div><p class="m">赤い線がAIの言った確率、帯が実際に勝った割合です。帯の先が線に近いほど正直な予想です。</p>
    <h3 style="margin-top:34px">単勝の回収率</h3><div class="led">${t.bets.map(s => `<div class="st"><div><b>${esc(s.name)}</b><br><small>${s.n.toLocaleString()}点・回収率 <b>${pct(s.roi, 0)}</b>・的中 ${pct(s.hit, 0)}</small></div><div class="ax"><i style="left:${x(s.lo)}%;width:${x(s.hi) - x(s.lo)}%"></i><u style="left:${x(s.roi)}%"></u><s style="left:${x(1)}%"></s></div></div>`).join('')}</div>
    <p class="m">赤い線が実際の回収率、帯が「運のぶれ」の幅（95%）、黒い線が100%です。どの買い方も100%に届いていません。確定オッズでの計算です。</p>
    ${!t.exo ? '' : `<h3 style="margin-top:34px">馬連・ワイド・三連複にも、もうかる歪みはなかった</h3><div class="scroll"><table class="lg"><thead><tr><th>買い方ごとの回収率</th><th>1〜10番人気</th><th>21番人気以下</th><th>期待値1以上</th></tr></thead><tbody>${t.exo.map(e => `<tr><td>${esc(e.name)}</td><td><b>${pct(e.top, 0)}</b></td><td>${pct(e.rest, 0)}</td><td>${pct(e.ev, 0)}</td></tr>`).join('')}</tbody></table></div><p class="m">人気薄の組み合わせほど回収率が低く、売れすぎています。</p>`}`;
    $('tb').querySelector('.tabs').onclick = e => { const v = e.target.dataset.g; if (v) { st.tg = v; drawTest(); } };
    const ev = test.bets.find(b => b.name.startsWith('期待値')); $('warn').textContent = `過去${test.races.toLocaleString()}レース（南関）の検証では、補正前のAIの期待値が1以上の馬を全部買うと、回収率は${pct(ev.roi, 0)}でした。今は、オッズを重く見て補正した期待値を出しています。「期待値で買う目」の過去の回収率は約${pct(test.value.all.roi, 0)}です。`;
  }

  /* ---------- 操作 ---------- */
  const show = () => {
    const h = location.hash.slice(1), v = ['race', 'horses', 'test'].includes(h) ? h : st.view; st.view = v;
    for (const k of ['race', 'horses', 'test']) $('v-' + k).hidden = k !== v;
    document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    scrollTo(0, 0); if (v === 'horses' && D) loadHorses();
  };
  const next = list => { const n = new Date(), hm = n.getHours() * 100 + n.getMinutes(), t = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; return list.find(r => r.date > t || (r.date === t && +r.post > hm)) || list[list.length - 1]; };
  // 最初に開くレース：前に選んだ競馬場 → 南関 → その日にある競馬場、の順。今日の分が全部終わっていれば次の日
  const first = () => { const up = next(D.races), R = D.races.filter(r => r.date === up.date), pick = v => { const a = R.filter(r => r.venue === v); return a.length ? next(a) : null; }; return pick(keep.get()) || NK.map(pick).find(Boolean) || up; };
  let ready = false;
  function drawDays(r) {
    const o = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`, ord = Object.keys(CODE);
    $('date').innerHTML = [...new Set(D.races.map(x => x.date))].sort().map(d => o(d, `${jd(d)}（${wd(d)}）`)).join(''); $('date').value = r.date;
    $('venue').innerHTML = [...new Set(D.races.filter(x => x.date === r.date).map(x => x.venue))].sort((a, b) => ord.indexOf(a) - ord.indexOf(b)).map(v => o(v, v)).join(''); $('venue').value = r.venue;
  }
  function wire() {
    addEventListener('hashchange', show);
    const go = (d, v) => { const R = D.races.filter(r => r.date === d), a = [v, ...NK, ...Object.keys(CODE)].map(x => R.filter(r => r.venue === x)).find(x => x.length); if (a) pickRace(next(a)); };
    $('date').onchange = e => go(e.target.value, keep.get() || $('venue').value);
    $('venue').onchange = e => { keep.set(e.target.value); go($('date').value, e.target.value); };
    $('cards').onclick = e => { const b = e.target.closest('[data-r]'); if (b) pickRace(D.races.find(r => r.key === b.dataset.r)); };
    $('sortr').onchange = e => { st.sort = e.target.value; pickRace(D.races.find(r => r.key === st.key)); };
    $('run').onclick = runOne;
    $('value').onclick = e => { const b = e.target.closest('[data-off]'); if (!b || !cur) return; const o = st.off[cur.r.key], k = b.dataset.off; o.has(k) ? o.delete(k) : o.add(k); drawValue(); $('value').querySelector(`[data-off="${k}"]`)?.focus(); };
    for (const k of ['pace', 'front', 'inn']) $(k).onchange = e => { st[k] = e.target.value; st.how = $('how').value = 'sim'; cancelAnimationFrame(anim); $('run').disabled = false; calc(); };
    $('list').addEventListener('toggle', e => { const d = e.target.dataset?.d; if (d) st.see[st.key + d] = e.target.open; }, true);
    $('how').onchange = e => { st.how = e.target.value; calc(); };
    $('list').onchange = e => {
      const d = e.target.dataset; cancelAnimationFrame(anim); $('run').disabled = false;
      if (d.n) { const v = +e.target.value; (st.odds[st.key] ||= {})[d.n] = v >= 1 ? v : null; calc(); }
      if (d.x) { (st.out[st.key] ||= {})[d.x] = e.target.checked; calc(); }
    };
    $('askf').onsubmit = e => { e.preventDefault(); askNow($('askq').value); $('askq').value = ''; };
    $('askx').onclick = e => { const q = e.target.dataset.q; if (q) askNow(q); };
    $('kinds').onclick = e => { const k = e.target.dataset.k; if (k && cur) { st.kind = k; drawTickets(); } };
    $('tick').oninput = e => { const { t, p } = e.target.dataset, v = +e.target.value; (st.tk[st.key] ||= {})[t] = v || undefined; e.target.nextElementSibling.textContent = v && p ? (v * p).toFixed(2) : '–'; };
    $('tsort').onchange = e => { st.tsort = e.target.value; if (cur) drawTickets(); };
    $('tmore').onclick = () => { st.more = !st.more; if (cur) drawTickets(); };
    $('hv').innerHTML = ['南関', '全国', ...Object.keys(CODE)].map(v => `<option>${v}</option>`).join(''); $('hv').value = st.hv; $('hv').onchange = e => { st.hv = e.target.value; st.show = 40; drawHorses(); };
    $('q').oninput = $('sort').onchange = () => { st.show = 40; drawHorses(); };
    $('more').onclick = () => { st.show += 60; drawHorses(); };
    $('hl').onclick = e => { const b = e.target.closest('[data-h]'); if (b) { st.open = st.open === b.dataset.h ? null : b.dataset.h; drawHorses(); } };
  }
  const start = async d => {
    Object.assign(st, d || {}); for (const k of ['how', 'pace', 'front', 'inn']) $(k).value = st[k]; show();
    const get = f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(f); return r.json(); });
    try { [D, log, test] = await Promise.all([get('data.json'), get('log.json'), get('test.json')]); } catch { $('srcText').textContent = '予想を読み込めませんでした。ページを開き直してください。'; return; }
    $('srcText').textContent = `${D.updated.replace(/-/g, '/')} 更新・公式データの${jd(D.last)}までの結果を反映`;
    wire(); if (st.view === 'horses') loadHorses(); drawTest();
    if (!D.races.length) { $('title').textContent = '今日は開催がありません'; $('cond').textContent = '次の出馬表が出ると、ここに予想が並びます。'; for (const i of ['date', 'venue', 'run', 'oval', 'sortr']) $(i).style.display = 'none'; document.querySelector('#v-race > .in').hidden = true; return; }
    pickRace(D.races.find(r => r.key === st.key) || first());
    ready = true; loadLive(); let seen = Date.now(); setInterval(() => { const r = cur?.r, m = r && r.date === new Date(Date.now() + 324e5).toISOString().slice(0, 10) ? toPost(r) : 99; if (!document.hidden && Date.now() - seen >= (m > 0 && m <= 9 ? 40e3 : 120e3)) { seen = Date.now(); loadLive(); } }, 10e3); // 見ているレースの締め切り前だけ、こまめに読み直す
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadLive(); });
  };
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ view: st.view, key: st.key, kind: st.kind, how: st.how, odds: st.odds, out: st.out, tk: st.tk, pace: st.pace, front: st.front, inn: st.inn }));
  if (hot?.ready) hot.ready(start); else start(hot?.data);
}

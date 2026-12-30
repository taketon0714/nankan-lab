// 画面側。毎朝の予想 data.json・記録 log.json・検証 test.json を読む。シミュレーションは engine.js（Keiba）。
{
  const K = self.Keiba, S = self.RaceSim, $ = i => document.getElementById(i);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pct = (x, d = 1) => (x * 100).toFixed(d) + '%', jd = s => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`, wd = s => '日月火水木金土'[new Date(s + 'T00:00').getDay()];
  const clock = s => /^\d{3,4}$/.test(s) ? s.replace(/(\d\d)$/, ':$1') : '';
  const GATE = [, ['#fff', '#111'], ['#111', '#fff'], ['#d3122b', '#fff'], ['#1455b8', '#fff'], ['#f3cf1d', '#111'], ['#1c7f3c', '#fff'], ['#ee7d1a', '#111'], ['#f49ab9', '#111']];
  const cap = h => `<span class="f" style="background:${GATE[h.gate]?.[0] || '#fff'};color:${GATE[h.gate]?.[1] || '#111'}">${+h.num}</span>`;
  const KIND = ['馬連', 'ワイド', '馬単', '三連複', '三連単', '複勝'], still = matchMedia('(prefers-reduced-motion:reduce)');
  const st = { view: 'race', key: null, kind: '馬連', how: 'sim', sort: 'no', lsort: 'num', tsort: 'p', more: false, odds: {}, out: {}, tk: {}, pace: '', front: 0, inn: 0, see: {}, open: null, show: 40 };
  let D = null, log = [], test = null, cur = null, anim = 0;

  /* ---------- 自信の星（過去の的中率で区切りを決めたもの） ---------- */
  const starOf = r => { const p = Math.max(0, ...r.runners.filter(h => h.p && !h.out).map(h => h.ps)); return [0.25, 0.35, 0.45, 0.6].filter(x => p >= x).length + 1; };
  const stars = n => `<span class="star" role="img" aria-label="自信 5段階の${n}">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  const WORD = ['', '難解', 'やや難解', 'ふつう', '自信あり', 'かなり自信あり'];

  /* ---------- リアルタイムのオッズ ---------- */
  const REPO = 'taketon0714/nankan-lab'; let live = null;
  // 期待値の補正：AIと市場(オッズ)の信頼度。2026年3〜7月（馬連は3〜12月）の結果から推定
  const TRUST = { 馬連: [0.109, 0.971], 馬単: [0.127, 0.913], 三連複: [0.064, 1.02], 三連単: [0.047, 0.982] }, LK = { 馬連: 'q', ワイド: 'w', 馬単: 'u', 三連複: 't', 三連単: 'x', 複勝: 'p' };
  async function loadLive() {
    const get = (u, h) => fetch(u, { cache: 'no-store', headers: h || {} }).then(r => { if (!r.ok) throw Error(r.status); return r.json(); });
    let j; try { j = await get(`https://api.github.com/repos/${REPO}/contents/odds.json?ref=live`, { Accept: 'application/vnd.github.raw+json' }); }
    catch { try { j = await get(`https://raw.githubusercontent.com/${REPO}/live/odds.json?${Date.now()}`); } catch { return drawStamp(true); } }
    if (!j || typeof j.r !== 'object') return;
    const fresh = !live || live.t !== j.t; live = j; if (!cur && !st.key) return;
    if (fresh && !(document.activeElement?.matches('input[type=number]'))) calc(true); else drawStamp();
  }
  const liveOf = r => live?.r?.[r.key];
  // 単勝オッズが出そろっているのに1頭だけ無い馬は、取消とみなす
  const gone = (r, h) => { const s = liveOf(r)?.s; return !!s && Object.keys(s).length >= 4 && !(h.num in s); };
  const isOut = (r, h) => { const o = st.out[r.key] || {}; return h.num in o ? o[h.num] : h.out || !!live?.d?.[r.key]?.x?.includes(h.num) || gone(r, h); };
  // 今日の終わったレースから、馬場の偏りと3着以内率を出す
  function today(r) {
    const Q = D.races.filter(x => x.date === r.date && x.venue === r.venue && x.key !== r.key && live?.d?.[x.key]?.c?.length === 2 && Object.keys(live.d[x.key].f).length >= 5), B = [], c = [[0, 0], [0, 0], [0, 0], [0, 0]];
    for (const q of Q) {
      const d = live.d[q.key], [o1, o4] = d.c, H = q.runners.filter(h => h.p && d.f[h.num]?.[1] && o1.includes(h.num) && o4.includes(h.num)); if (H.length < 5) continue;
      const n = H.length, k = o4.length - 1, best = Math.min(...H.map(h => d.f[h.num][1])), g = H.map((_, i) => i / (n - 1)), p4 = H.map(h => o4.indexOf(h.num) / k);
      B.push({ s: H.map(h => h.s), g, p1: H.map(h => o1.indexOf(h.num) / (o1.length - 1)), p4, y: H.map(h => -Math.min((d.f[h.num][1] - best) * 1600 / q.dist, 6)) });
      H.forEach((h, i) => [p4[i] <= 0.3, p4[i] >= 0.6, g[i] <= 0.34, g[i] >= 0.66].forEach((t, j) => { if (t) { c[j][1]++; if (d.f[h.num][0] <= 3) c[j][0]++; } }));
    }
    if (!B.length) return null; const b = S.bias(B, D.stage), lim = x => Math.max(-2, Math.min(2, x));
    return { n: B.length, front: lim((b.front - 0.2) * 0.5), inn: lim(b.inn * 0.5), rate: c.map(x => x[1] ? x[0] / x[1] : null), going: Q.length ? live.d[Q[Q.length - 1].key].g : '' };
  }
  const setting = k => st[k] === 'auto' ? cur0?.[k] ?? 0 : +st[k]; let cur0 = null;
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
    const r = cur?.r, l = r && liveOf(r), left = l ? toPost(r) : 0, w = !l ? '' : left > 0 ? `発走まで約${left < 60 ? left + '分' : Math.floor(left / 60) + '時間' + left % 60 + '分'}` : live.t.slice(11) >= clock(r.post).padStart(5, '0') ? '締め切り後のオッズ' : '発走時刻を過ぎました';
    $('live').innerHTML = l ? `<b>オッズ ${esc(live.t.slice(5).replace('-', '/'))} 時点</b>　${w}　約2分ごとに更新` : err ? 'オッズを読み込めませんでした。少し待つと自動でやり直します。' : 'このレースのオッズはまだ発売前か、取得前です';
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
    for (const t in TRUST) {
      const od = l[LK[t]]; if (!od) continue; const K = Object.keys(od).filter(k => P[t][k]); if (K.length < 3) continue;
      const u = K.map(k => TRUST[t][0] * Math.log(P[t][k]) - TRUST[t][1] * Math.log(od[k])), m = Math.max(...u), e = u.map(x => Math.exp(x - m)), S = e.reduce((x, y) => x + y, 0);
      out[t] = Object.fromEntries(K.map((k, i) => [k, { p: e[i] / S, o: od[k], ev: e[i] / S * od[k] }]));
    }
    return out;
  }

  /* ---------- 予想 ---------- */
  const group = r => r.date + '|' + r.venue;
  function pickRace(r) {
    cancelAnimationFrame(anim); $('run').disabled = false; st.key = r.key; $('day').value = group(r);
    $('cards').innerHTML = D.races.filter(x => group(x) === group(r)).sort((x, y) => st.sort === 'star' ? Math.max(...y.runners.map(h => h.ps || 0)) - Math.max(...x.runners.map(h => h.ps || 0)) : x.no - y.no).map(x => { const t = x.runners.filter(h => h.p).sort((a, b) => b.ps - a.ps)[0]; return `<button data-r="${esc(x.key)}" aria-pressed="${x === r}"><b>${x.no}R<span>${clock(x.post)}</span></b><span class="top1">${t ? cap(t) + pct(t.ps, 0) : ''}</span>${stars(starOf(x))}</button>`; }).join('');
    $('no').hidden = false; $('no').textContent = r.no + 'R'; $('title').textContent = r.cls || `${r.venue} ${r.no}R`; $('cards').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    { const n = starOf(r), s = test.stars[n - 1]; $('conf').innerHTML = `${stars(n)} ${WORD[n]}　<small>★${n}のレースで◎が勝った割合 ${pct(s.単勝[0], 0)}</small>`; }
    $('cond').innerHTML = [r.venue, `ダート${+r.dist}m（${r.turn}）`, clock(r.post) && clock(r.post) + '発走', r.going && '馬場 ' + r.going, r.runners.length + '頭'].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
    calc();
  }
  function calc(quiet) {
    const r = D.races.find(x => x.key === st.key);
    cur0 = today(r);
    const L = r.runners.filter(h => h.p && !isOut(r, h));
    if (L.length < 2) { cur = null; $('list').innerHTML = '<p>2頭以上いないと計算できません。除外を外してください。</p>'; $('tick').innerHTML = ''; return; }
    const odds = L.map(h => winOdds(r, h)), full = odds.every(o => o >= 1), nums = L.map(h => h.num);
    const P = S.prep(L.map((h, i) => ({ s: h.s, e: h.e, g: L.length > 1 ? i / (L.length - 1) : 0 })), D.stage), dev = develop(P, L.length);
    let sim = dev, sd = null, mu = null;
    if (st.how !== 'sim') {
      const T = L.reduce((s, h) => s + h.p, 0); let p = L.map(h => h.p / T);
      if (st.how === 'mix' && full) p = K.blend(p, K.market(odds), D.ab);
      sd = L.map(h => h.sd); mu = K.calibrate(L.map(h => h.mu), sd, p); sim = K.simulate(mu, sd); sim.win = p;
    }
    const hand = r.runners.some(h => liveOf(r)?.s?.[h.num] && !L.includes(h)); // 市場では走る馬を手で外したとき、期待値は出さない
    const ai = L.reduce((s, h) => s + h.p, 0), fair = full && !hand ? K.blend(L.map(h => h.p / ai), K.market(odds), D.ab) : null, same = quiet && cur?.r === r && cur.L.length === L.length;
    cur = { r, L, odds, full, fair, P, dev, p: sim.win, top3: sim.top3, tk: K.tickets(sim, nums), hand, ev: hand ? {} : fairEV(r, { T: sim.T, m: sim.m, win: sim.win }, nums) };
    drawPick(); drawFlow(); drawToday(); drawTrend(); drawList(); drawTickets(); drawStamp(); if (!same) stage();
  }
  // 展開シミュレーションを1万回
  const opt = () => ({ z: st.pace === '' ? undefined : +st.pace, front: setting('front'), inn: setting('inn') });
  function develop(P, n, m = 10000) {
    const U = K.rng(9), win = Array(n).fill(0), top3 = Array(n).fill(0), lead = Array(n).fill(0), four = Array(n).fill(0), T = new Map(), O = opt(); let fast = 0, slow = 0;
    for (let q = 0; q < m; q++) {
      const { r1, r4, f, z } = S.run(P, D.stage, U, O); if (z > 0.6) fast++; else if (z < -0.6) slow++; let a = -1, b = -1, c = -1;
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
  function drawToday() {
    const t = cur0, base = D.trend?.[cur.r.venue]?.base, nm = ['4コーナーで前', '4コーナーで後ろ', '内の馬番', '外の馬番'], d = live?.d?.[cur.r.key], now = d && (d.g || d.w) ? `今の馬場 <b>${esc(d.g || '–')}</b>${d.w ? '・' + esc(d.w) : ''}` : '';
    if (!t || !base) { $('today').innerHTML = now ? `<p>${now}</p><small>今日の前残り・差しの傾向は、1レース終わると出ます。</small>` : '<small>今日の馬場の傾向は、開催が始まって1レース終わると出ます。</small>'; return; }
    const w = (x, a, b) => x >= 0.7 ? 'かなり' + a : x >= 0.3 ? 'やや' + a : x <= -0.7 ? 'かなり' + b : x <= -0.3 ? 'やや' + b : '';
    const say = [w(t.front, '前残り', '差し有利'), w(t.inn, '内有利', '外有利')].filter(Boolean).join('・') || 'はっきりした偏りなし';
    $('today').innerHTML = `<p><b>今日の馬場（${t.n}レース終了）：<span class="say">${say}</span></b>　${now}</p><div class="tr">${nm.map((n, i) => `<span>${n} <b>${t.rate[i] === null ? '–' : pct(t.rate[i], 0)}</b><small>（ふだん${pct(base[i], 0)}）</small></span>`).join('')}</div><small>3着以内に入った割合。強い馬がたまたま前にいた影響は除いて判定しています。上の「前と後ろ」「内と外」で「今日の結果に合わせる」を選ぶと、シミュレーションに反映します。過去の検証では反映すると的中率が少し下がったので、最初は切ってあります。${t.n < 4 ? 'まだレースが少ないので、変わりやすい判定です。' : ''}</small>`;
  }
  function drawTrend() {
    const t = D.trend?.[cur.r.venue]; if (!t || !t.races) { $('trend').innerHTML = ''; return; }
    const nm = ['4コーナーで前', '4コーナーで後ろ', '内の馬番', '外の馬番'], dif = t.now.map((v, i) => v - t.base[i]), say = (a, b, x, y) => dif[a] - dif[b] > 0.06 ? x : dif[a] - dif[b] < -0.06 ? y : '';
    const w = [say(0, 1, 'いつもより前が残っている', 'いつもより後ろが届いている'), say(2, 3, '内の馬番が走っている', '外の馬番が走っている')].filter(Boolean).join('・') || 'いつもと大きな差はない';
    $('trend').innerHTML = `<p><b>${esc(cur.r.venue)}の最近の馬場：${w}</b></p><div class="tr">${nm.map((n, i) => `<span>${n} <b>${pct(t.now[i], 0)}</b><small>（ふだん${pct(t.base[i], 0)}）</small></span>`).join('')}</div><small>${jd(t.days[0])}〜${jd(t.days[t.days.length - 1])}の${+t.days.length}開催日・${+t.races}レースの3着以内率。馬場の傾向は次の日まで続かないことが多いので、予想には自動で入れていません。</small>`;
  }
  const reasons = h => { const m = x => Math.exp(x); return `<div class="why">${(h.why || []).map(([k, v]) => `<span class="${v > 0 ? 'up' : 'dn'}">${esc(k)} <b>×${m(v).toFixed(1)}</b></span>`).join('') || '<small>目立った強みも弱みもありません</small>'}</div>`; };
  const lastRun = h => h.last ? `前走 ${esc(h.last.d)} ${h.last.f ? `${+h.last.f}着/${+h.last.n}頭` : ''}${h.last.p ? `（${+h.last.p}番人気）` : ''}${h.last.z ? '　' + esc(h.last.z) : ''}　<span class="${h.last.j > 0 ? 'good' : h.last.j < 0 ? 'bad' : ''}">${esc(h.last.t)}</span>` : '前走 地方競馬での成績なし';
  const r0 = () => cur.r;
  function drawSkew() {
    const l = liveOf(cur.r), sk = S.skew(l?.s, l?.x), on = Object.keys(sk).length, f = on && Object.keys(l.s).sort((a, b) => l.s[a] - l.s[b])[0], left = on ? toPost(cur.r) : 0;
    $('skew').innerHTML = on && sk[f] < 0.85 ? `<p><b>1番人気の${+f}番は、三連単ではそれほど買われていません</b>（×${sk[f].toFixed(2)}）${left > 30 ? '<br><small>まだ発走まで時間があるので、大きく変わります。</small>' : ''}</p>` : '';
  }
  function drawList() {
    drawSkew();
    const lv = liveOf(r0()), sk = S.skew(lv?.s, lv?.x), tag = h => { const v = sk[h.num], o = lv?.s?.[h.num]; return v === undefined ? '' : S.cheap(v, o) ? `<span class="sk lo">単勝が割安 ×${v.toFixed(2)}</span>` : S.dear(v) ? `<span class="sk hi">単勝が割高 ×${v.toFixed(2)}</span>` : ''; };
    const { r, L, odds, p, top3, dev } = cur, live = new Map(L.map((h, i) => [h.num, i])), foc = document.activeElement?.id;
    const ord = [...r.runners].sort((a, b) => (p[live.get(b.num)] ?? -1) - (p[live.get(a.num)] ?? -1));
    const mark = h => { const k = L.includes(h) ? ord.indexOf(h) : 99; return k === 0 ? '<span class="mk hon">◎</span>' : k === 1 ? '<span class="mk">○</span>' : k === 2 ? '<span class="mk">▲</span>' : cur.und?.includes(h.num) ? '<span class="mk ana">穴</span>' : k < 5 ? '<span class="mk">△</span>' : '<span class="mk"></span>'; };
    $('list').innerHTML = `<div class="r h"><span>印</span><span>番</span><span>馬名　騎手　斤量</span><span>能力</span><span>勝率</span><span>3着内</span><span>先頭</span><span>単勝</span><span>期待値</span><span>除外</span></div>` + (st.lsort === 'num' ? [...ord].sort((a, b) => a.num - b.num) : ord).map(h => {
      const i = live.get(h.num), on = i !== undefined, o = on ? odds[i] : winOdds(r, h);
      return `<div class="r${on ? '' : ' gone'}">${mark(h)}${cap(h)}<div class="nm"><b>${esc(h.horse)}</b><small>${esc(h.jockey)}${h.weight ? '　' + h.weight : ''}</small><br>${h.ov?.length ? `<span class="ovr${h.ov.length > 1 ? ' x2' : ''}">${h.ov.length > 1 ? '買われすぎ危険' : '買われすぎ注意'}：${h.ov.map(esc).join('・')}</span>` : ''}${on ? tag(h) : ''}</div>
      <div class="ab sub">${h.p ? (h.seen ? `<small class="mo">能力 </small>${h.a.toFixed(0)} <small>±${h.as.toFixed(0)}</small>` : '<small class="mo">能力 </small>–') : ''}</div>
      <div class="p">${on ? `<strong>${pct(p[i], p[i] < 0.0995 ? 1 : 0)}</strong>` : gone(r, h) ? '取消' : '除外'}</div><div class="t3 sub">${on ? `<small class="mo">3着内 </small>${pct(top3[i], 0)}` : ''}</div><div class="ld">${on ? `<small class="mo">先頭 </small>${pct(dev.lead[i], 0)}` : ''}</div>
      <div class="od"><input type="number" id="o${h.num}" data-n="${h.num}" min="1" step="0.1" inputmode="decimal" value="${o ?? ''}" aria-label="${h.num}番の単勝オッズ">${on ? moved(r, h) : ''}</div>
      <div class="ev sub">${on && cur.fair ? '<small class="mo">期待値 </small>' + (cur.fair[i] * o).toFixed(2) : '–'}</div><div class="out"><input type="checkbox" id="x${h.num}" data-x="${h.num}" ${on ? '' : 'checked'} aria-label="${h.num}番を除外"><span class="mo"><br>除外</span></div>${on ? `<details class="read" data-d="${h.num}" ${st.see[r.key + h.num] ? 'open' : ''}><summary>${lastRun(h)}</summary>${reasons(h)}</details>` : ''}</div>`;
    }).join('') + (st.how === 'mix' && !cur.full ? '<p class="m" style="padding-top:8px">全頭のオッズがまだないので、AIの計算だけの勝率です。全頭ぶん入れると混ざります。</p>' : '');
    if (foc && /^[ox]\d+$/.test(foc)) $(foc)?.focus();
  }
  // 推奨買い目：自動設定のときは毎朝記録した買い目、設定や出走馬を変えたときはその場の計算
  function drawMid(auto) {
    const { r, L, dev, odds } = cur, l = liveOf(r), T3 = auto && r.c ? r.c : K.tickets({ T: dev.T, m: dev.m }, L.map(h => h.num)).三連複;
    const m = cur.hand ? null : S.mid(L.map((h, i) => ({ num: h.num, ai: auto ? h.ps : dev.win[i], odds: odds[i], bad: (h.ov || []).length >= 2 })), T3, l?.t), by = n => L.find(h => h.num === n);
    cur.und = m ? m.und.map(u => u.num) : [];
$('mid').innerHTML = '<h3>中穴狙い</h3>' + (!m ? '<p>オッズがそろうと、過小評価の馬を含む三連複がここに出ます。</p>' : !m.c.length ? '<p>このレースは該当なし。オッズが動くと変わります。</p>' : `<div class="und">${m.und.map(u => `<div class="bk">${cap(by(u.num))}<b>${esc(by(u.num).horse)}</b><small>勝率 AI ${pct(u.ai, 0)}、オッズでは ${pct(u.mk, 0)}</small></div>`).join('')}</div><div class="bt"><b>三連複<small>各100円で${m.c.length}点</small></b>${m.c.map(x => `<div class="bk">${x.n.map(n => cap(by(n))).join('<i>-</i>')}<small>${x.o}倍</small></div>`).join('')}</div>`) + (m ? '<p class="m">過去の的中 7%、回収率 97%（運のぶれ 79〜117%）</p>' : '');
  }
  function drawPick() {
    const { r, L } = cur, n = starOf(r), s = test.stars[n - 1], auto = st.how === 'sim' && st.pace === '' && +st.front === 0 && +st.inn === 0 && r.pick && Object.values(r.pick).flat().every(([k]) => k.split('-').every(x => L.some(h => h.num === +x)));
    const bad = new Set(L.filter(h => (h.ov || []).length >= 2).map(h => h.num)), g = (t, m) => cur.tk[t].filter(([k]) => !String(k).split(/[-→]/).some(x => bad.has(+x))).slice(0, m).map(([k, p]) => [String(k).replace(/→/g, '-'), p]), pk = auto ? r.pick : { u: g('馬単', 1), t: g('三連複', 1), x: g('三連単', 3) }, l = liveOf(r), gate = x => L.find(h => h.num === +x);
    const one = (t, k, sep) => { const o = l?.[t]?.[k]; return `<div class="bk">${k.split('-').map(x => cap(gate(x) || { num: x })).join(`<i>${sep}</i>`)}${o ? `<small>${o}倍</small>` : ''}</div>`; };
    const row = (name, t, sep, main) => `<div class="bt"><b>${name}${main ? '（本線）' : ''}<small>的中 ${pct(s[name][0], 0)}　回収 ${pct(s[name][1], 0)}</small></b>${pk[t].map(([k]) => one(t, k, sep)).join('')}</div>`;
    const go = n >= 4, hot = Object.entries(cur.ev).flatMap(([t, e]) => Object.entries(e).filter(x => x[1].ev >= 1).map(([k, x]) => [t, k, x])).sort((a, b) => b[2].ev - a[2].ev);
    drawMid(auto && L.length === r.runners.filter(h => h.p).length); // 取消が出たら、抜いて走らせ直した確率を使う
    $('pick').innerHTML = `<h3>${go ? '推奨買い目' : n === 3 ? '買うなら、この目' : '見送り推奨'}</h3>${n < 3 ? `<p>★${n}は当たりにくいレースです。無理に買わないのが一番減りません。</p>` : ''}${auto ? '' : '<p class="m">馬場や出走馬を変えたときの買い目です。成績の記録には入りません。</p>'}${bad.size ? `<div class="cut"><p>買われすぎで外した馬</p>${L.filter(h => bad.has(h.num)).map(h => `<div class="bk">${cap(h)}${esc(h.horse)}<small>${h.ov.map(esc).join('、')}</small></div>`).join('')}</div>` : ''}${row('三連複', 't', '-', go)}${row('馬単', 'u', '→')}${row('三連単', 'x', '→')}<p class="m">的中と回収は、過去の★${n}のレースの成績です。</p>${hot.length ? `<div class="bt"><b>期待値1以上</b>${hot.slice(0, 6).map(([t, k, x]) => `<div class="bk">${t} ${k.replace(/-/g, /単/.test(t) ? '→' : '-')}<small>${x.o}倍（${x.ev.toFixed(2)}）</small></div>`).join('')}<small>${hot.length > 6 ? `ほか${hot.length - 6}点。` : ''}補正後の数字です。勝てる証拠はまだありません。</small></div>` : ''}`;
  }
  function drawTickets() {
    const tk = st.tk[st.key] || {}, E = cur.ev[st.kind], l = liveOf(cur.r)?.[LK[st.kind]], norm = k => String(k).replace(/→/g, '-');
    $('kinds').innerHTML = KIND.map(k => `<button data-k="${k}" aria-pressed="${k === st.kind}">${k}</button>`).join('');
    const byEV = st.tsort === 'ev' && E, all = byEV ? Object.entries(E).sort((a, b) => b[1].ev - a[1].ev).map(([k, x]) => [/単/.test(st.kind) ? k.replace(/-/g, '→') : k, x.p]) : cur.tk[st.kind];
    const good = Object.entries(cur.ev).map(([t, e]) => [t, Object.values(e).filter(x => x.ev >= 1).length]), tot = good.reduce((s, x) => s + x[1], 0);
    $('look').innerHTML = good.length ? (tot ? `<b>補正後の期待値1以上：${good.filter(x => x[1]).map(x => `${x[0]} ${x[1]}点`).join('・')}</b><br><small>過去の検証では、ここまで絞っても勝てる証拠はありませんでした（馬単は76レースで的中0）。</small>` : '<b>見：馬連・馬単・三連複・三連単に、割に合う目はありません</b><br><small>オッズが動くと変わります。</small>') : cur.hand ? '<small>オッズがついている馬を手で外しているので、期待値は出していません。</small>' : '<small>オッズが出ると、割に合う目があるかをここに出します。</small>';
    const head = '<div class="t m"><span>買い目</span><span>確率</span><span>損益分岐</span><span>今のオッズ</span><span>期待値</span></div>';
    const row = ([k, p]) => { const id = st.kind + k, x = E?.[norm(k)], q = x ? x.p : p, o = tk[id] ?? x?.o ?? l?.[norm(k)], ev = x ? (o * q) : null; return `<div class="t${ev >= 1 ? ' hot' : ''}"><b>${k}</b><span>${pct(q, q < 0.01 ? 2 : 1)}</span><span>${(1 / q).toFixed(1)}</span><input type="number" min="1" step="0.1" inputmode="decimal" data-t="${id}" data-p="${x ? q : ''}" value="${o ?? ''}" aria-label="${st.kind} ${k} のオッズ"><b>${ev ? ev.toFixed(2) : '–'}</b></div>`; };
    const a = all.slice(0, st.more ? 60 : 12), m = Math.ceil(a.length / 2);
    $('tick').innerHTML = `<div>${head}${a.slice(0, m).map(row).join('')}</div><div>${head}${a.slice(m).map(row).join('')}</div>`; $('tmore').textContent = st.more ? '少なく見る' : 'もっと見る';
    $('tnote').textContent = E ? '確率と期待値は、AIとオッズを過去の実績に合わせて混ぜた「補正後」の数字です。' : /ワイド|複勝/.test(st.kind) ? 'ワイドと複勝は、期待値の補正をまだ用意していないので、確率とオッズだけ出します。' : 'オッズがまだないので、シミュレーションで出た割合です。';
  }

  /* ---------- コースの絵とアニメーション ---------- */
  const X0 = 190, X1 = 810, CY = 165, RY = 92, LAP = { 大井: 1600, 船橋: 1400, 川崎: 1200, 浦和: 1200 };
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
    $('oval').innerHTML = ring(150, 'fill="var(--soft)" stroke="var(--ink)" stroke-width="2"') + ring(74, 'fill="var(--bg)" stroke="var(--ink)" stroke-width="2"') +
      `<line x1="${gx}" x2="${gx}" y1="${CY + 74}" y2="${CY + 150}" stroke="var(--red)" stroke-width="4"/><text x="${gx}" y="${CY + 60}" text-anchor="middle" font-size="22" fill="currentColor">ゴール</text>` +
      `<text x="500" y="${CY + 8}" text-anchor="middle" font-size="26" fill="currentColor" id="left"></text>` +
      L.map((x, i) => { const [b, c] = GATE[x.gate] || GATE[1]; return `<g id="h${i}"><circle r="15" fill="${b}" stroke="#000" stroke-width="1"/><text y="6.5" text-anchor="middle" font-size="18" font-weight="900" fill="${c}">${x.num}</text></g>`; }).join('');
    const o = oneRace(1); place(o, 0.9);
    $('res').innerHTML = '<span class="m">1万回のうちの1回を再現します。馬どうしの差は、見やすく広げています。</span>';
  }
  function oneRace(seed) { // 展開シミュレーションの1回分
    const { r, L, P } = cur, x = S.run(P, D.stage, K.rng(seed), opt()), best = Math.max(...x.f), gap = x.f.map(v => (best - v) * r.dist / 1600);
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
  function drawHorses() {
    const q = $('q').value.trim(), k = $('sort').value, val = { ab: h => h.a, n: h => h.c, last: h => K.dayOf(h.r[h.r.length - 1][0]) }[k];
    const all = D.horses.filter(h => h.n.includes(q)).sort((a, b) => val(b) - val(a) || b.a - a.a), x = v => Math.max(0, Math.min(100, (v - 15) / 70 * 100)), id = h => h.n + h.b;
    $('hl').innerHTML = `<div class="hr h"><span></span><span>馬名</span><span>低い ← 能力 → 高い</span><span>能力</span><span>走数</span></div>` + (all.slice(0, st.show).map((h, i) => `<button class="hr" data-h="${esc(id(h))}" aria-expanded="${st.open === id(h)}"><span class="m">${i + 1}</span><b>${esc(h.n)}</b><span class="rng"><i style="left:${x(h.a - 2 * h.s)}%;width:${x(h.a + 2 * h.s) - x(h.a - 2 * h.s)}%"></i><u style="left:${x(h.a)}%"></u></span><b>${h.a.toFixed(1)}</b><span>${h.c}</span></button>${st.open === id(h) ? detail(h) : ''}`).join('') || '<p style="padding:16px 0">その名前の馬は見つかりません。南関で最近150日以内に走った馬だけを載せています。</p>');
    $('more').hidden = all.length <= st.show;
  }
  const tm = t => t ? Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0') : '–';
  function detail(h) {
    return `<div class="dt"><p><b>競馬場との相性</b>　${Object.entries(h.v).map(([v, a]) => `${esc(v)} ${a >= 0 ? '+' : ''}${a.toFixed(1)}`).join('　')}</p><div class="scroll"><table><thead><tr><th>最近のレース</th><th>距離</th><th>馬場</th><th>着順</th><th>タイム</th><th>人気</th></tr></thead><tbody>${[...h.r].reverse().map(([d, v, no, dist, g, f, n, t, pop]) => `<tr><td>${esc(d.slice(2).replace(/-/g, '/'))} ${esc(v)}${+no}R</td><td>${+dist}m</td><td>${esc(g)}</td><td><b>${+f}着</b>/${+n}</td><td>${tm(t)}</td><td>${pop ?? '–'}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  /* ---------- 検証 ---------- */
  function bets() {
    const R = log.filter(r => r.r), row = (nm, t, S) => { const n = S.reduce((s, r) => s + r.r[t][0], 0), g = S.reduce((s, r) => s + r.r[t][1], 0), h = S.filter(r => r.r[t][1] > 0).length; return `<tr><td>${nm}</td><td>${S.length}</td><td>${S.length ? pct(h / S.length, 0) : '–'}</td><td>${n ? (g - n >= 0 ? '+' : '−') + Math.abs(g - n).toLocaleString() + '円' : '–'}</td><td><b>${n ? pct(g / n, 0) : '–'}</b></td></tr>`; }, H = R.filter(r => r.s[0][1] >= 0.45);
    return `<div class="scroll"><table class="lg"><thead><tr><th>買い方（1点100円）</th><th>レース</th><th>的中</th><th>収支</th><th>回収率</th></tr></thead><tbody>${row('中穴狙い（三連複・条件に合う目を全部）', 'm', log.filter(r => r.r?.m))}${row('単勝が割安な馬の単勝', 'v', log.filter(r => r.r?.v))}${row('本線：★4以上の三連複1点', 't', H)}${row('三連複1点（全レース）', 't', R)}${row('馬単1点（全レース）', 'u', R)}${row('三連単3点（全レース）', 'x', R)}</tbody></table></div><p class="m">発走前に記録した買い目だけを、翌朝に自動で答え合わせします。「単勝が割安な馬」は締め切り時のオッズ、「中穴狙い」は朝の予想と締め切り時のオッズから決めた目で数えます。過去33か月の検証では、本線の回収率は91%でした。${R.length < 300 ? 'レース数が少ないうちは、運で大きくぶれます。' : ''}</p>`;
  }
  function drawTest() {
    const t = test, g = v => Math.exp(-v), x = v => Math.min(100, Math.max(0, v / 1.5 * 100)), best = t.ll.blend < t.ll.market && t.gain > 2 * t.se;
    $('verdict').textContent = best ? 'AIを混ぜると、オッズだけの予想より当たった' : 'まだ、オッズだけの予想に勝てていない';
    $('vsub').textContent = `${t.from}〜${t.to}の南関${t.races.toLocaleString()}レースを、それぞれ事前のデータだけで予想した結果です。この期間は、AIの調整には使っていません。`;
    const top = r => r.s ? r.s[0] : [r.n[0], r.p[0]], ans = log.filter(r => r.w), hit = ans.filter(r => r.w[top(r)[0]]), ret = hit.reduce((s, r) => s + r.w[top(r)[0]], 0);
    $('tb').innerHTML = `<h3 style="margin-top:12px">毎朝出した予想の成績</h3><div class="sc"><div><small>結果が出たレース</small><strong>${ans.length}</strong></div><div><small>1位の的中</small><strong>${ans.length ? pct(hit.length / ans.length, 0) : '–'}</strong></div><div><small>単勝の回収率</small><strong>${ans.length ? (ret / ans.length).toFixed(0) + '%' : '–'}</strong></div></div><p class="m">${ans.length ? `発走前に記録した予想だけを数えています。${ans.length < 500 ? '500レースくらいたまるまでは、運のぶれが大きい数字です。' : ''}` : '発走前に記録した予想だけを数えます。最初の結果は翌朝に出ます。'}</p>
    ${ans.length ? `<div class="scroll"><table class="lg"><thead><tr><th>最近の結果</th><th>予想1位</th><th>確率</th><th>勝ち馬</th><th>払戻</th></tr></thead><tbody>${ans.slice(-12).reverse().map(r => { const [d, v, no] = r.k.split('|'), w = Object.entries(r.w); return `<tr><td>${jd(d)} ${esc(v)}${+no}R</td><td>${+top(r)[0]}番</td><td>${pct(top(r)[1], 0)}</td><td>${r.w[top(r)[0]] ? '<b style="color:var(--red)">的中</b>' : w.map(a => +a[0] + '番').join('・')}</td><td>${w.map(a => (+a[1]).toLocaleString() + '円').join('・')}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
    <h3 style="margin-top:34px">推奨買い目の成績（これからの記録）</h3>${bets()}
    <h3 style="margin-top:34px">星ごとの的中率</h3><p class="m">${esc(t.starsFrom)}の${t.stars.reduce((s, x) => s + x.n, 0).toLocaleString()}レースを、毎月それより前のデータだけで予想した結果です。</p><div class="scroll"><table class="lg"><thead><tr><th>自信</th><th>レース数</th><th>単勝1点</th><th>馬単1点</th><th>三連複1点</th><th>三連単3点</th></tr></thead><tbody>${[...t.stars].reverse().map(s => `<tr><td>${stars(s.star)}</td><td>${s.n.toLocaleString()}<br><small>${pct(s.share, 0)}</small></td>${['単勝', '馬単', '三連複', '三連単'].map(k => `<td><b>${pct(s[k][0], 0)}</b><br><small>回収 ${pct(s[k][1], 0)}</small></td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="m">太字が的中率です。星は「当たりやすさ」で、「もうかりやすさ」ではありません。どの星でも、回収率は100%に届いていません。</p>
    <h3 style="margin-top:34px">買われすぎの馬（単勝を全部買ったときの回収率）</h3><div class="scroll"><table class="lg"><thead><tr><th>タイプ</th><th>2024年4月〜25年</th><th>2026年</th></tr></thead><tbody>${t.over.map(o => `<tr><td>${esc(o[0])}</td><td>${pct(o[1], 0)}</td><td><b>${pct(o[2], 0)}</b></td></tr>`).join('')}</tbody></table></div><p class="m">印が2つ以上の馬は、買い目から外しています。1つだけの馬まで外すと回収率が下がったので、注意の表示だけにしています。</p>
    <h3 style="margin-top:34px">展開シミュレーションの実力</h3><div class="sc"><div><small>1位の的中</small><strong>${pct(t.stage.hit, 0)}</strong></div><div><small>単勝の回収率</small><strong>${pct(t.stage.roi, 0)}</strong></div><div><small>最初に先頭の馬を的中</small><strong>${pct(t.stage.lead, 0)}</strong></div></div><p class="m">1位の馬の成績です。最初に先頭へ立つ馬は、適当に選ぶと${pct(t.stage.leadRnd, 0)}しか当たりません。</p>
    <h3 style="margin-top:34px">過去レースでの検証：勝ち馬につけていた確率（平均）</h3><div class="sc">${[['オッズだけ', t.ll.market], ['AIだけ', t.ll.model], ['両方まぜる', t.ll.blend]].map(([n, v]) => `<div><small>${n}</small><strong>${pct(g(v))}</strong></div>`).join('')}</div><p class="m">高いほど良い予想です。全頭を同じ確率にすると約9%になります。（対数尤度の幾何平均）</p>
    <h3 style="margin-top:34px">AIの「◯%」は本当か</h3><div class="led">${t.cal.map(c => `<div class="st"><div><b>AIが約${pct(c.p, 0)}と言った馬</b><br><small>${c.n.toLocaleString()}頭・実際に勝ったのは <b>${pct(c.a, 0)}</b></small></div><div class="ax"><i style="left:0;width:${c.a * 100 / .6}%"></i><u style="left:${c.p * 100 / .6}%"></u></div></div>`).join('')}</div><p class="m">赤い線がAIの言った確率、帯が実際に勝った割合です。帯の先が線に近いほど正直な予想です。</p>
    <h3 style="margin-top:34px">単勝の回収率</h3><div class="led">${t.bets.map(s => `<div class="st"><div><b>${esc(s.name)}</b><br><small>${s.n.toLocaleString()}点・回収率 <b>${pct(s.roi, 0)}</b>・的中 ${pct(s.hit, 0)}</small></div><div class="ax"><i style="left:${x(s.lo)}%;width:${x(s.hi) - x(s.lo)}%"></i><u style="left:${x(s.roi)}%"></u><s style="left:${x(1)}%"></s></div></div>`).join('')}</div>
    <p class="m">赤い線が実際の回収率、帯が「運のぶれ」の幅（95%）、黒い線が100%です。どの買い方も100%に届いていません。確定オッズでの計算です。</p>
    <h3 style="margin-top:34px">馬連・ワイド・三連複にも、もうかる歪みはなかった</h3><div class="scroll"><table class="lg"><thead><tr><th>買い方ごとの回収率</th><th>1〜10番人気</th><th>21番人気以下</th><th>期待値1以上</th></tr></thead><tbody>${t.exo.map(e => `<tr><td>${esc(e.name)}</td><td><b>${pct(e.top, 0)}</b></td><td>${pct(e.rest, 0)}</td><td>${pct(e.ev, 0)}</td></tr>`).join('')}</tbody></table></div><p class="m">人気薄の組み合わせほど回収率が低く、売れすぎています。</p>`;
    const ev = t.bets.find(b => b.name.startsWith('期待値')); $('warn').textContent = `過去${t.races.toLocaleString()}レースの検証では、補正前のAIの期待値が1以上の馬を全部買うと、回収率は${pct(ev.roi, 0)}でした。今は、オッズを重く見て補正した期待値を出しています。`;
  }

  /* ---------- 操作 ---------- */
  const show = () => {
    const h = location.hash.slice(1), v = ['race', 'horses', 'test'].includes(h) ? h : st.view; st.view = v;
    for (const k of ['race', 'horses', 'test']) $('v-' + k).hidden = k !== v;
    document.querySelectorAll('nav a').forEach(a => a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    scrollTo(0, 0);
  };
  const next = list => { const n = new Date(), hm = n.getHours() * 100 + n.getMinutes(), t = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; return list.find(r => r.date > t || (r.date === t && +r.post > hm)) || list[list.length - 1]; };
  function wire() {
    addEventListener('hashchange', show);
    $('day').onchange = e => pickRace(next(D.races.filter(r => group(r) === e.target.value)));
    $('cards').onclick = e => { const b = e.target.closest('[data-r]'); if (b) pickRace(D.races.find(r => r.key === b.dataset.r)); };
    $('sortr').onchange = e => { st.sort = e.target.value; pickRace(D.races.find(r => r.key === st.key)); };
    $('run').onclick = runOne;
    for (const k of ['pace', 'front', 'inn']) $(k).onchange = e => { st[k] = e.target.value; st.how = $('how').value = 'sim'; cancelAnimationFrame(anim); $('run').disabled = false; calc(); };
    $('list').addEventListener('toggle', e => { const d = e.target.dataset?.d; if (d) st.see[st.key + d] = e.target.open; }, true);
    $('how').onchange = e => { st.how = e.target.value; calc(); };
    $('list').onchange = e => {
      const d = e.target.dataset; cancelAnimationFrame(anim); $('run').disabled = false;
      if (d.n) { const v = +e.target.value; (st.odds[st.key] ||= {})[d.n] = v >= 1 ? v : null; calc(); }
      if (d.x) { (st.out[st.key] ||= {})[d.x] = e.target.checked; calc(); }
    };
    $('kinds').onclick = e => { const k = e.target.dataset.k; if (k && cur) { st.kind = k; drawTickets(); } };
    $('tick').oninput = e => { const { t, p } = e.target.dataset, v = +e.target.value; (st.tk[st.key] ||= {})[t] = v || undefined; e.target.nextElementSibling.textContent = v && p ? (v * p).toFixed(2) : '–'; };
    $('lsort').onchange = e => { st.lsort = e.target.value; if (cur) drawList(); };
    $('tsort').onchange = e => { st.tsort = e.target.value; if (cur) drawTickets(); };
    $('tmore').onclick = () => { st.more = !st.more; if (cur) drawTickets(); };
    $('q').oninput = $('sort').onchange = () => { st.show = 40; drawHorses(); };
    $('more').onclick = () => { st.show += 60; drawHorses(); };
    $('hl').onclick = e => { const b = e.target.closest('[data-h]'); if (b) { st.open = st.open === b.dataset.h ? null : b.dataset.h; drawHorses(); } };
  }
  const start = async d => {
    Object.assign(st, d || {}); for (const k of ['how', 'pace', 'front', 'inn']) $(k).value = st[k]; show();
    const get = f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(f); return r.json(); });
    try { [D, log, test] = await Promise.all([get('data.json'), get('log.json'), get('test.json')]); } catch { $('srcText').textContent = '予想を読み込めませんでした。ページを開き直してください。'; return; }
    $('srcText').textContent = `${D.updated.replace(/-/g, '/')} 更新　${jd(D.last)}までの結果を反映`;
    wire(); drawHorses(); drawTest();
    if (!D.races.length) { $('title').textContent = '今日は南関の開催がありません'; $('cond').textContent = '次の出馬表が出ると、ここに予想が並びます。'; for (const i of ['day', 'sortr', 'cards']) $(i).style.display = 'none'; $('full').hidden = true; return; }
    $('day').innerHTML = [...new Map(D.races.map(r => [group(r), r])).values()].map(r => `<option value="${esc(group(r))}">${jd(r.date)}（${wd(r.date)}）${esc(r.venue)}</option>`).join('');
    pickRace(D.races.find(r => r.key === st.key) || next(D.races));
    loadLive(); setInterval(() => { if (!document.hidden) loadLive(); }, 100e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) loadLive(); });
  };
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ view: st.view, key: st.key, kind: st.kind, how: st.how, odds: st.odds, out: st.out, tk: st.tk, pace: st.pace, front: st.front, inn: st.inn }));
  if (hot?.ready) hot.ready(start); else start(hot?.data);
}

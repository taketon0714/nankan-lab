// 画面側。毎朝の予想 data.json・記録 log.json・検証 test.json を読む。シミュレーションは engine.js（Keiba）。
{
  const K = self.Keiba, S = self.RaceSim, $ = i => document.getElementById(i);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pct = (x, d = 1) => (x * 100).toFixed(d) + '%', jd = s => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`, wd = s => '日月火水木金土'[new Date(s + 'T00:00').getDay()];
  const clock = s => /^\d{3,4}$/.test(s) ? s.replace(/(\d\d)$/, ':$1') : '';
  const GATE = [, ['#fff', '#111'], ['#111', '#fff'], ['#d3122b', '#fff'], ['#1455b8', '#fff'], ['#f3cf1d', '#111'], ['#1c7f3c', '#fff'], ['#ee7d1a', '#111'], ['#f49ab9', '#111']];
  const cap = h => `<span class="f" style="background:${GATE[h.gate]?.[0] || '#fff'};color:${GATE[h.gate]?.[1] || '#111'}">${+h.num}</span>`;
  const KIND = ['馬連', 'ワイド', '馬単', '三連複', '三連単', '複勝'], still = matchMedia('(prefers-reduced-motion:reduce)');
  const st = { view: 'race', key: null, kind: '馬連', how: 'sim', sort: 'no', odds: {}, out: {}, tk: {}, pace: '', front: 0, inn: 0, see: {}, open: null, show: 40 };
  let D = null, log = [], test = null, cur = null, anim = 0;

  /* ---------- 自信の星（過去の的中率で区切りを決めたもの） ---------- */
  const starOf = r => { const p = Math.max(0, ...r.runners.filter(h => h.p && !h.out).map(h => h.ps)); return [0.25, 0.35, 0.45, 0.6].filter(x => p >= x).length + 1; };
  const stars = n => `<span class="star" role="img" aria-label="自信 5段階の${n}">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  const WORD = ['', '難解', 'やや難解', 'ふつう', '自信あり', 'かなり自信あり'];

  /* ---------- 予想 ---------- */
  const group = r => r.date + '|' + r.venue;
  function pickRace(r) {
    cancelAnimationFrame(anim); $('run').disabled = false; st.key = r.key; $('day').value = group(r);
    $('cards').innerHTML = D.races.filter(x => group(x) === group(r)).sort((x, y) => st.sort === 'star' ? Math.max(...y.runners.map(h => h.ps || 0)) - Math.max(...x.runners.map(h => h.ps || 0)) : x.no - y.no).map(x => { const t = x.runners.filter(h => h.p).sort((a, b) => b.ps - a.ps)[0]; return `<button data-r="${esc(x.key)}" aria-pressed="${x === r}"><span>${x.no}R <span style="font-weight:400">${clock(x.post)}</span></span><span style="justify-self:end">${t ? cap(t) : ''}</span><strong>${t ? pct(t.ps, 0) : ''}</strong><small>${t ? esc(t.horse) : ''}</small>${stars(starOf(x))}</button>`; }).join('');
    $('title').textContent = `${r.venue} ${r.no}R　${r.dist}m`;
    { const n = starOf(r), s = test.stars[n - 1]; $('conf').innerHTML = `${stars(n)} <b>${WORD[n]}</b>　<span>過去の★${n}のレースでは、1位の馬が${pct(s.単勝[0], 0)}勝っています</span>`; }
    $('cond').textContent = [r.cls, clock(r.post) && clock(r.post) + '発走', r.turn + '回り', r.going && '馬場 ' + r.going, r.runners.length + '頭'].filter(Boolean).join('・');
    calc();
  }
  function calc() {
    const r = D.races.find(x => x.key === st.key), out = st.out[r.key] || {}, od = st.odds[r.key] || {};
    const L = r.runners.filter(h => h.p && !(h.num in out ? out[h.num] : h.out));
    if (L.length < 2) { cur = null; $('list').innerHTML = '<p>2頭以上いないと計算できません。除外を外してください。</p>'; $('tick').innerHTML = ''; return; }
    const odds = L.map(h => h.num in od ? od[h.num] : h.odds), full = odds.every(o => o >= 1), nums = L.map(h => h.num);
    const P = S.prep(L.map((h, i) => ({ s: h.s, e: h.e, g: L.length > 1 ? i / (L.length - 1) : 0 })), D.stage), dev = develop(P, L.length);
    let sim = dev, sd = null, mu = null;
    if (st.how !== 'sim') {
      const T = L.reduce((s, h) => s + h.p, 0); let p = L.map(h => h.p / T);
      if (st.how === 'mix' && full) p = K.blend(p, K.market(odds), D.ab);
      sd = L.map(h => h.sd); mu = K.calibrate(L.map(h => h.mu), sd, p); sim = K.simulate(mu, sd); sim.win = p;
    }
    cur = { r, L, odds, full, P, dev, p: sim.win, top3: sim.top3, tk: K.tickets(sim, nums) };
    drawFlow(); drawTrend(); drawList(); drawTickets(); stage();
  }
  // 展開シミュレーションを1万回
  const opt = () => ({ z: st.pace === '' ? undefined : +st.pace, front: +st.front, inn: +st.inn });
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
  function drawTrend() {
    const t = D.trend?.[cur.r.venue]; if (!t || !t.races) { $('trend').innerHTML = ''; return; }
    const nm = ['4コーナーで前', '4コーナーで後ろ', '内の馬番', '外の馬番'], dif = t.now.map((v, i) => v - t.base[i]), say = (a, b, x, y) => dif[a] - dif[b] > 0.06 ? x : dif[a] - dif[b] < -0.06 ? y : '';
    const w = [say(0, 1, 'いつもより前が残っている', 'いつもより後ろが届いている'), say(2, 3, '内の馬番が走っている', '外の馬番が走っている')].filter(Boolean).join('・') || 'いつもと大きな差はない';
    $('trend').innerHTML = `<p><b>${esc(cur.r.venue)}の最近の馬場：${w}</b></p><div class="tr">${nm.map((n, i) => `<span>${n} <b>${pct(t.now[i], 0)}</b><small>（ふだん${pct(t.base[i], 0)}）</small></span>`).join('')}</div><small>${jd(t.days[0])}〜${jd(t.days[t.days.length - 1])}の${+t.days.length}開催日・${+t.races}レースの3着以内率。馬場の傾向は次の日まで続かないことが多いので、予想には自動で入れていません。</small>`;
  }
  const reasons = h => { const m = x => Math.exp(x); return `<div class="why">${(h.why || []).map(([k, v]) => `<span class="${v > 0 ? 'up' : 'dn'}">${esc(k)} <b>×${m(v).toFixed(1)}</b></span>`).join('') || '<small>目立った強みも弱みもありません</small>'}</div>`; };
  const lastRun = h => h.last ? `<b>前走</b> ${esc(h.last.d)} ${h.last.f ? `${+h.last.f}着/${+h.last.n}頭` : ''}${h.last.p ? `（${+h.last.p}番人気）` : ''}${h.last.z ? '・' + esc(h.last.z) : ''}　<span class="${h.last.j > 0 ? 'good' : h.last.j < 0 ? 'bad' : ''}">${esc(h.last.t)}</span>` : '<b>前走</b> 地方競馬での成績なし';
  function drawList() {
    const { r, L, odds, p, top3, dev } = cur, live = new Map(L.map((h, i) => [h.num, i])), mx = Math.max(...p), foc = document.activeElement?.id;
    const ord = [...r.runners].sort((a, b) => (p[live.get(b.num)] ?? -1) - (p[live.get(a.num)] ?? -1));
    $('list').innerHTML = `<div class="r h"><span>馬番</span><span>馬名</span><span>能力</span><span>1着になる確率</span><span>3着以内</span><span>最初に先頭</span><span>単勝オッズ</span><span class="ev" style="font:inherit">期待値</span><span>除外</span></div>` + ord.map(h => {
      const i = live.get(h.num), on = i !== undefined, o = on ? odds[i] : (st.odds[r.key]?.[h.num] ?? h.odds);
      return `<div class="r${on ? '' : ' gone'}">${cap(h)}<div><b>${esc(h.horse)}</b><small>${esc(h.jockey)}${h.weight ? ' ' + h.weight + 'kg' : ''}</small></div>
      <div class="ab">${h.p ? (h.seen ? `<small class="mo">能力 </small>${h.a.toFixed(0)} <small>±${h.as.toFixed(0)}</small>` : '<small>成績データなし</small>') : ''}</div>
      <div class="p">${on ? `<i style="width:${p[i] / mx * 64}%"></i><strong>${pct(p[i])}</strong>` : '除外'}</div><div class="t3">${on ? `<small class="mo">3着以内 </small>${pct(top3[i], 0)}` : ''}</div><div class="ld">${on ? `<small class="mo">先頭 </small>${pct(dev.lead[i], 0)}` : ''}</div>
      <div class="od"><input type="number" id="o${h.num}" data-n="${h.num}" min="1" step="0.1" inputmode="decimal" value="${o ?? ''}" aria-label="${h.num}番の単勝オッズ"></div>
      <div class="ev">${on && o ? (p[i] * o).toFixed(2) : '–'}</div><div class="out"><input type="checkbox" id="x${h.num}" data-x="${h.num}" ${on ? '' : 'checked'} aria-label="${h.num}番を除外"></div>${on ? `<details class="read" data-d="${h.num}" ${(st.see[r.key + h.num] ?? ord.indexOf(h) < 3) ? 'open' : ''}><summary>${lastRun(h)}</summary>${reasons(h)}</details>` : ''}</div>`;
    }).join('') + (st.how === 'mix' && !cur.full ? '<p class="m" style="padding-top:8px">全頭のオッズがまだないので、AIの計算だけの勝率です。全頭ぶん入れると混ざります。</p>' : '');
    if (foc && /^[ox]\d+$/.test(foc)) $(foc)?.focus();
  }
  function drawTickets() {
    const tk = st.tk[st.key] || {};
    $('kinds').innerHTML = KIND.map(k => `<button data-k="${k}" aria-pressed="${k === st.kind}">${k}</button>`).join('');
    const head = '<div class="t m"><span>買い目</span><span>確率</span><span>損益分岐</span><span>今のオッズ</span><span>期待値</span></div>';
    const row = ([k, p]) => { const id = st.kind + k, o = tk[id]; return `<div class="t"><b>${k}</b><span>${pct(p)}</span><span>${(1 / p).toFixed(1)}</span><input type="number" min="1" step="0.1" inputmode="decimal" data-t="${id}" data-p="${p}" value="${o ?? ''}" aria-label="${st.kind} ${k} のオッズ"><b>${o ? (o * p).toFixed(2) : '–'}</b></div>`; };
    const a = cur.tk[st.kind].slice(0, 12), m = Math.ceil(a.length / 2);
    $('tick').innerHTML = `<div>${head}${a.slice(0, m).map(row).join('')}</div><div>${head}${a.slice(m).map(row).join('')}</div>`;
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
    $('oval').innerHTML = ring(152, 'fill="var(--sand2)"') + ring(150, 'fill="none" stroke="#fff" stroke-width="4"') + ring(100, 'fill="none" stroke="#0000" ') + ring(74, 'fill="var(--turf)" stroke="#fff" stroke-width="4"') +
      `<ellipse cx="500" cy="${CY + 4}" rx="150" ry="30" fill="light-dark(#8cc3d8,#27495a)"/><path d="M400 ${CY - 2}q50 -9 100 0t90 0" fill="none" stroke="#fff8" stroke-width="3"/>` +
      `<line x1="${gx}" x2="${gx}" y1="${CY + 76}" y2="${CY + 150}" stroke="#fff" stroke-width="5"/><line x1="${gx}" x2="${gx}" y1="${CY + 76}" y2="${CY + 150}" stroke="var(--red)" stroke-width="5" stroke-dasharray="8 8"/><text x="${gx}" y="${CY + 62}" text-anchor="middle" font-size="22" font-weight="900" fill="#fff">ゴール</text>` +
      `<text x="500" y="${CY - 42}" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" id="left"></text>` +
      L.map((x, i) => { const [b, c] = GATE[x.gate] || GATE[1]; return `<g id="h${i}"><ellipse cx="3" cy="13" rx="15" ry="5" fill="#0004"/><circle r="15" fill="${b}" stroke="#2a1d10" stroke-width="2"/><text y="6.5" text-anchor="middle" font-size="18" font-weight="900" fill="${c}">${x.num}</text></g>`; }).join('');
    const o = oneRace(1); place(o, 0.9);
    $('res').innerHTML = '<span class="m">ボタンを押すと、1万回のうちの1回を再現します。毎回結果が変わります（馬どうしの差は見やすく広げています）。</span>';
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
  function drawTest() {
    const t = test, g = v => Math.exp(-v), x = v => Math.min(100, Math.max(0, v / 1.5 * 100)), best = t.ll.blend < t.ll.market && t.gain > 2 * t.se;
    $('verdict').textContent = best ? 'AIを混ぜると、オッズだけの予想より当たった' : 'まだ、オッズだけの予想に勝てていない';
    $('vsub').textContent = `${t.from}〜${t.to}の南関${t.races.toLocaleString()}レースを、それぞれ事前のデータだけで予想した結果です。この期間は、AIの調整には使っていません。`;
    const top = r => r.s ? r.s[0] : [r.n[0], r.p[0]], ans = log.filter(r => r.w), hit = ans.filter(r => r.w[top(r)[0]]), ret = hit.reduce((s, r) => s + r.w[top(r)[0]], 0);
    $('tb').innerHTML = `<h3 style="margin-top:12px">毎朝出した予想の成績</h3><div class="sc"><div><small>結果が出たレース</small><strong>${ans.length}</strong></div><div><small>1位の的中</small><strong>${ans.length ? pct(hit.length / ans.length, 0) : '–'}</strong></div><div><small>単勝の回収率</small><strong>${ans.length ? (ret / ans.length).toFixed(0) + '%' : '–'}</strong></div></div><p class="m">${ans.length ? `発走前に記録した予想だけを数えています。${ans.length < 500 ? '500レースくらいたまるまでは、運のぶれが大きい数字です。' : ''}` : '発走前に記録した予想だけを数えます。最初の結果は翌朝に出ます。'}</p>
    ${ans.length ? `<div class="scroll"><table class="lg"><thead><tr><th>最近の結果</th><th>予想1位</th><th>確率</th><th>勝ち馬</th><th>払戻</th></tr></thead><tbody>${ans.slice(-12).reverse().map(r => { const [d, v, no] = r.k.split('|'), w = Object.entries(r.w); return `<tr><td>${jd(d)} ${esc(v)}${+no}R</td><td>${+top(r)[0]}番</td><td>${pct(top(r)[1], 0)}</td><td>${r.w[top(r)[0]] ? '<b style="color:var(--red)">的中</b>' : w.map(a => +a[0] + '番').join('・')}</td><td>${w.map(a => (+a[1]).toLocaleString() + '円').join('・')}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
    <h3 style="margin-top:34px">星ごとの的中率</h3><p class="m">${esc(t.starsFrom)}の${t.stars.reduce((s, x) => s + x.n, 0).toLocaleString()}レースを、毎月それより前のデータだけで予想した結果です。</p><div class="scroll"><table class="lg"><thead><tr><th>自信</th><th>レース数</th><th>単勝1点</th><th>馬単1点</th><th>三連複1点</th><th>三連単3点</th></tr></thead><tbody>${[...t.stars].reverse().map(s => `<tr><td>${stars(s.star)}</td><td>${s.n.toLocaleString()}<br><small>${pct(s.share, 0)}</small></td>${['単勝', '馬単', '三連複', '三連単'].map(k => `<td><b>${pct(s[k][0], 0)}</b><br><small>回収 ${pct(s[k][1], 0)}</small></td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="m">太字が的中率です。星は「当たりやすさ」で、「もうかりやすさ」ではありません。どの星でも、回収率は100%に届いていません。</p>
    <h3 style="margin-top:34px">展開シミュレーションの実力</h3><div class="sc"><div><small>1位の的中</small><strong>${pct(t.stage.hit, 0)}</strong></div><div><small>単勝の回収率</small><strong>${pct(t.stage.roi, 0)}</strong></div><div><small>最初に先頭の馬を的中</small><strong>${pct(t.stage.lead, 0)}</strong></div></div><p class="m">1位の馬の成績です。最初に先頭へ立つ馬は、適当に選ぶと${pct(t.stage.leadRnd, 0)}しか当たりません。</p>
    <h3 style="margin-top:34px">過去レースでの検証：勝ち馬につけていた確率（平均）</h3><div class="sc">${[['オッズだけ', t.ll.market], ['AIだけ', t.ll.model], ['両方まぜる', t.ll.blend]].map(([n, v]) => `<div><small>${n}</small><strong>${pct(g(v))}</strong></div>`).join('')}</div><p class="m">高いほど良い予想です。全頭を同じ確率にすると約9%になります。（対数尤度の幾何平均）</p>
    <h3 style="margin-top:34px">AIの「◯%」は本当か</h3><div class="led">${t.cal.map(c => `<div class="st"><div><b>AIが約${pct(c.p, 0)}と言った馬</b><br><small>${c.n.toLocaleString()}頭・実際に勝ったのは <b>${pct(c.a, 0)}</b></small></div><div class="ax"><i style="left:0;width:${c.a * 100 / .6}%"></i><u style="left:${c.p * 100 / .6}%"></u></div></div>`).join('')}</div><p class="m">赤い線がAIの言った確率、帯が実際に勝った割合です。帯の先が線に近いほど正直な予想です。</p>
    <h3 style="margin-top:34px">単勝の回収率</h3><div class="led">${t.bets.map(s => `<div class="st"><div><b>${esc(s.name)}</b><br><small>${s.n.toLocaleString()}点・回収率 <b>${pct(s.roi, 0)}</b>・的中 ${pct(s.hit, 0)}</small></div><div class="ax"><i style="left:${x(s.lo)}%;width:${x(s.hi) - x(s.lo)}%"></i><u style="left:${x(s.roi)}%"></u><s style="left:${x(1)}%"></s></div></div>`).join('')}</div>
    <p class="m">赤い線が実際の回収率、帯が「運のぶれ」の幅（95%）、黒い線が100%です。どの買い方も100%に届いていません。確定オッズでの計算です。</p>
    <h3 style="margin-top:34px">馬連・ワイド・三連複にも、もうかる歪みはなかった</h3><div class="scroll"><table class="lg"><thead><tr><th>買い方ごとの回収率</th><th>1〜10番人気</th><th>21番人気以下</th><th>期待値1以上</th></tr></thead><tbody>${t.exo.map(e => `<tr><td>${esc(e.name)}</td><td><b>${pct(e.top, 0)}</b></td><td>${pct(e.rest, 0)}</td><td>${pct(e.ev, 0)}</td></tr>`).join('')}</tbody></table></div><p class="m">人気薄の組み合わせほど回収率が低く、売れすぎています。</p>`;
    const ev = t.bets.find(b => b.name.startsWith('期待値')); $('warn').textContent = `過去${t.races.toLocaleString()}レースの検証では、AIの期待値が1以上の馬を全部買うと、回収率は${pct(ev.roi, 0)}でした。`;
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
    $('tick').oninput = e => { const { t, p } = e.target.dataset, v = +e.target.value; (st.tk[st.key] ||= {})[t] = v || undefined; e.target.nextElementSibling.textContent = v ? (v * p).toFixed(2) : '–'; };
    $('q').oninput = $('sort').onchange = () => { st.show = 40; drawHorses(); };
    $('more').onclick = () => { st.show += 60; drawHorses(); };
    $('hl').onclick = e => { const b = e.target.closest('[data-h]'); if (b) { st.open = st.open === b.dataset.h ? null : b.dataset.h; drawHorses(); } };
  }
  const start = async d => {
    Object.assign(st, d || {}); for (const k of ['how', 'pace', 'front', 'inn']) $(k).value = st[k]; show();
    const get = f => fetch(f, { cache: 'no-cache' }).then(r => { if (!r.ok) throw Error(f); return r.json(); });
    try { [D, log, test] = await Promise.all([get('data.json'), get('log.json'), get('test.json')]); } catch { $('srcText').textContent = '予想を読み込めませんでした。ページを開き直してください。'; return; }
    $('srcText').textContent = `${D.updated.replace(/-/g, '/')} 更新・公式データの${jd(D.last)}までの結果を反映`;
    wire(); drawHorses(); drawTest();
    if (!D.races.length) { $('title').textContent = '今日は南関の開催がありません'; $('cond').textContent = '次の出馬表が出ると、ここに予想が並びます。'; for (const i of ['day', 'run', 'oval', 'sortr']) $(i).style.display = 'none'; document.querySelector('#v-race > .in').hidden = true; return; }
    $('day').innerHTML = [...new Map(D.races.map(r => [group(r), r])).values()].map(r => `<option value="${esc(group(r))}">${jd(r.date)}（${wd(r.date)}）${esc(r.venue)}</option>`).join('');
    pickRace(D.races.find(r => r.key === st.key) || next(D.races));
  };
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ view: st.view, key: st.key, kind: st.kind, how: st.how, odds: st.odds, out: st.out, tk: st.tk, pace: st.pace, front: st.front, inn: st.inn }));
  if (hot?.ready) hot.ready(start); else start(hot?.data);
}

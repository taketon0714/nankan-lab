// 毎朝の予想：all.csv + coef.json + payback.json + (前回の log.json) → data.json, log.json, summary.txt
const fs=require('fs'),M=require('./model.js'),K=M.K,S=require('../site/race.js'),{paceTable}=require('./pace.js');const read=(f,d)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{if(d===undefined)throw Error('読めない: '+f);return d}};
const NK={coef:read('coef.json'),stage:read('stage.json')},OT={coef:read('coef_o.json'),stage:read('stage_o.json')},VN=read('venue.json'),NF=read('nf.json',{}),{v:RB,v2:RB2}=read('resid.json'),gp=v=>{const g=M.NAN.has(v)?NK:OT,q=VN[v];return q?{coef:{...g.coef,b:q.b},stage:q.stage}:g}, // 重み・展開・買われすぎの印は競馬場ごと（venue.json）
 pay=read('payback.json'),combo=read('paycombo.json'),log=read('../site/log.json');
const now=new Date(Date.now()+9*36e5),today=now.toISOString().slice(0,10),stamp=now.toISOString().slice(0,16).replace('T',' ');
const c=K.parseCSV(fs.readFileSync('all.csv','utf8')),{races}=K.buildRaces(c,K.guessMap(c.header));
const done=races.filter(r=>r.done),up=races.filter(r=>(!r.done||r.date===today)&&r.date>=today&&r.runners.filter(h=>!h.out).length>=2);
const day=K.dayOf(today),f=K.fit(done.filter(r=>r.date<today),day,M.OPT.half,M.OPT.cap,M.OPT.iters),fig=M.figures(f),hist=M.history(done.filter(r=>r.date<today)),P=M.people(done.filter(r=>r.date<today));
// 南関で最近走った馬を基準に、能力を平均50・標準偏差10にする
const runs=new Map();for(const r of done)for(const h of r.runners)if(h.finish){if(!runs.has(h.id))runs.set(h.id,{name:h.horse,v:new Set(),r:[]});const x=runs.get(h.id);x.r.push([r.date,r.venue,r.no,r.dist,r.going,h.finish,r.runners.filter(q=>q.finish).length,h.time,h.pop]);x.v.add(r.venue)}
const act=[...runs].filter(([id,x])=>x.v.size&&day-K.dayOf(x.r.at(-1)[0])<=150&&f.H.has(id));
const A=act.filter(([id,x])=>[...x.v].some(v=>M.NAN.has(v))).map(([id])=>f.e.h[f.H.get(id)]),m=A.reduce((a,b)=>a+b,0)/A.length,sd=Math.sqrt(A.reduce((a,b)=>a+(b-m)**2,0)/A.length),ix=v=>+(50+10*(v-m)/sd).toFixed(1),rd=(v,d=4)=>+v.toFixed(d);
const horses=act.map(([id,x])=>{const i=f.H.get(id);return{n:x.name,b:id.slice(-2),a:ix(f.e.h[i]),s:rd(10*Math.sqrt(f.pv.h[i])/sd,1),c:x.r.length,v:Object.fromEntries([...x.v].map(v=>[v,rd(10*f.e.v[f.HV.get(id+'|'+v)]/sd,1)])),r:x.r.slice(-5)}}).sort((a,b)=>b.a-a.a);
// ---- 読み：前走の流れ、評価の理由、馬場の傾向 ----
const Z=paceTable(races),past=new Map();for(const r of done)for(const h of r.runners)if(h.finish||h.pop){if(!past.has(h.id))past.set(h.id,[]);past.get(h.id).push([r,h])}
function lastRace(h,r){const a=(past.get(h.id)||[]).filter(x=>x[0].date<r.date),l=a.at(-1);if(!l)return null;const [q,x]=l,n=q.runners.filter(y=>y.finish).length,z=Z.get(q.key),gap=x.finish&&x.time?Math.max(0,x.time-Math.min(...q.runners.filter(y=>y.finish&&y.time).map(y=>y.time))):null;
  const base=`${+q.date.slice(5,7)}/${+q.date.slice(8)} ${q.venue}${q.dist}m`,o={d:base,f:x.finish,n,p:x.pop,j:0,t:''};if(!x.finish){o.t='走り切れなかった';return o}
  const fr=x.pos!=null&&x.pos<=.3,bk=x.pos!=null&&x.pos>=.6,top=x.finish<=3,up=x.pos!=null&&x.pos4!=null?x.pos-x.pos4:0;
  o.z=z===undefined?null:z>.6?'速い流れ':z<-.6?'遅い流れ':'平均的な流れ';
  if(z>.6&&fr){o.t=top?'速い流れを前で粘った。着順以上に強い内容':'速い流れを前で受けて苦しくなった。展開は不利';o.j=1}
  else if(z<-.6&&bk){o.t=top?'遅い流れを後ろから届いた。着順以上に強い内容':'前が止まらない遅い流れで後ろから。展開は不利';o.j=1}
  else if(z<-.6&&fr){o.t=top?'遅い流れを前で運べた。展開に恵まれた':'遅い流れを前で運んでも伸びなかった。物足りない';o.j=-1}
  else if(z>.6&&bk){o.t=top?'前が苦しくなる流れを後ろから差した。展開に恵まれた':'前が苦しくなる流れでも届かなかった。物足りない';o.j=-1}
  else o.t=(fr?'前から':bk?'後ろから':'中団から')+(up>=.25?'道中で上がっていき':up<=-.25?'道中で下がって':'')+(x.finish===1?'勝ち切った':gap!=null?`、勝ち馬と${gap.toFixed(1)}秒差`:'の競馬');
  return o}
// 買われすぎ注意：同じ競馬場・同じ人気の馬より回収率が低いタイプ。前半と後半の両方で成り立った競馬場だけで使う
function over(h,r){const a=over0(h,r),q=VN[r.venue]||{f:[],x:false};return q.x&&a.length>=2?{l:a,bad:true}:{l:a.filter(t=>q.f.includes(t)),bad:false}}
function over0(h,r){const a=(past.get(h.id)||[]).filter(x=>x[0].date<r.date),o=[],l=a.at(-1);if(h.age>=8)o.push('8歳以上');if(l){const [q,x]=l,F=q.runners.filter(y=>y.finish),n=q.runners.filter(y=>!y.out).length;
  if(x.finish&&(x.finish-1)/Math.max(1,n-1)>=.8)o.push('前走大敗');const f3=F.map(y=>y.last3).filter(Boolean);if(x.finish>=4&&x.last3&&x.last3===Math.min(...f3))o.push('前走上がり最速で4着以下');
  const e=a.slice(-3).map(y=>y[1].pos).filter(v=>v!=null);if(e.length&&e.reduce((s,v)=>s+v,0)/e.length>=.7)o.push('追い込み馬')}return o}
// 道悪が苦手：重・不良の3着以内率が、良・稍重より25ポイント以上低い（どちらも3走以上）。[重不良の3着以内,走数,良稍重の3着以内,走数]
function wet(h,r){const c=[0,0,0,0];for(const [q,x] of past.get(h.id)||[]){if(q.date>=r.date||!x.finish||!q.going)continue;const i=/^(重|不良)$/.test(q.going)?0:2;c[i+1]++;if(x.finish<=3)c[i]++}return c[1]>=3&&c[3]>=3&&c[0]/c[1]<=c[2]/c[3]-.25?c:null}
const GR={'能力(タイム)':['能力','近3走の最高','前走の指数','不確かさ'],騎手:['騎手'],競馬場との相性:['競馬場相性'],斤量:['斤量'],先行力:['先行力'],'近走の人気':['過去の人気'],調教師の近況:['調教師の近況'],クラスの変化:['賞金の変化'],'年齢・性別':['年齢','牝馬'],'間隔・前走着順':['前走着順','休み明け','間隔'],実績が少ない:['出走歴なし']};
const why=(v,coef)=>Object.entries(GR).map(([k,a])=>[k,rd(a.reduce((s,x)=>{const i=coef.names.indexOf(x);return i<0?s:s+coef.b[i]*v[i]},0),2)]).filter(x=>Math.abs(x[1])>=.12).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,6);
const share=(L,sel)=>{let a=0,b=0;for(const r of L){const f=r.runners.filter(h=>h.finish);if(f.length<6)continue;f.forEach((h,i)=>{if(sel(h,i,f.length)){b++;if(h.finish<=3)a++}})}return b?rd(a/b,3):null};
const F1=h=>h.pos4!=null&&h.pos4<=.3,B1=h=>h.pos4!=null&&h.pos4>=.6,I1=(h,i,n)=>i/(n-1)<=.34,O1=(h,i,n)=>i/(n-1)>=.66;
const trend=Object.fromEntries([...new Set(up.map(r=>r.venue))].map(v=>{const V=done.filter(r=>r.venue===v&&r.date<today),d=[...new Set(V.map(r=>r.date))].slice(-5),L=V.filter(r=>d.includes(r.date)),s=[F1,B1,I1,O1];return[v,{days:d,races:L.length,now:s.map(f=>share(L,f)),base:s.map(f=>share(V,f))}]}));
// 人気では説明できない強さ：[1着の力, ふだんの位置取り, 枠の外寄り, 2・3着の力]
// 細かい展開シミュレーションの材料：[実力, 走りのばらつき, 走数, 間隔, 上がり, 4角からの伸び]（オッズは使わない）
const S2=read('sim2.json'),sim2=(r,num,x)=>{const f=NF[r.key]?.[num],V=S2.v[r.venue];if(!f||!V)return null;const v=[...x,...f.slice(0,28)];if(v.length!==V.b.length)throw Error('項目の数が違う');return[rd(v.reduce((s,y,i)=>s+y*V.b[i],0)),...[16,24,25,5,7].map(i=>rd(f[i],3))]},V2=v=>{if(!S2.v[v])return null;const{b,...q}=S2.v[v],g=gp(v).stage;return{...q,uf:g.uf,ug:g.ug}};
const resid=(r,num,x)=>{const f=NF[r.key]?.[num],b=RB[r.venue];if(!f||!b)return null;const v=[...x,...f];if(v.length!==b.length)throw Error('項目の数が違う');return[rd(v.reduce((s,y,i)=>s+y*b[i],0)),rd(f[21],3),rd(f[27],3),rd(v.reduce((s,y,i)=>s+y*RB2[r.venue][i],0))]};
const out=up.map(r=>{const {coef,stage}=gp(r.venue),{L,X}=M.features(f,fig,hist,r,P),Xs=X.map(v=>coef.cols.map(c=>v[c])),p=M.score(Xs,coef.b),Q=X.map((v,i)=>({s:Xs[i].reduce((s,x,k)=>s+x*coef.b[k],0),e:.5+v[6],g:X.length>1?i/(X.length-1):0})),P0=S.prep(Q,stage),R0=K.rng(9),w=X.map(()=>.5),T=new Map();for(let i=0;i<20000;i++){const f=S.run(P0,stage,R0).f;let a=-1,b=-1,c=-1;for(let j=0;j<f.length;j++){if(a<0||f[j]>f[a]){c=b;b=a;a=j}else if(b<0||f[j]>f[b]){c=b;b=j}else if(c<0||f[j]>f[c])c=j}w[a]++;const k=a*10000+(b+1)*100+c+1;T.set(k,(T.get(k)||0)+1)}
  const tk=K.tickets({T,m:20000},L.map(x=>x.run.num)),bad=new Set(r.runners.filter(h=>over(h,r).bad).map(h=>h.num)),g=(a,n)=>a.filter(x=>!String(x[0]).split(/[-→]/).some(k=>bad.has(+k))).slice(0,n).map(x=>[String(x[0]).replace(/→/g,'-'),rd(x[1])]),pick={u:g(tk.馬単,1),t:g(tk.三連複,1),x:g(tk.三連単,3)};const ps=w.map(x=>x/(20000+X.length*.5));const c3=tk.三連複.filter(x=>x[1]>=.03).map(x=>[x[0],rd(x[1])]);return{key:r.key,...(M.NAN.has(r.venue)?{c:c3}:{}),date:r.date,venue:r.venue,no:r.no,post:r.post,dist:r.dist,turn:r.turn,going:r.going,cls:r.cls,pick,
  runners:r.runners.map(h=>{const i=L.findIndex(x=>x.run===h),x=L[i];return{num:h.num,gate:h.gate,horse:h.horse,jockey:h.jockey,weight:h.weight,odds:h.odds,out:h.out,...(x?{a:ix(x.ab),as:rd(10*Math.sqrt(x.abVar)/sd,1),seen:x.seen,mu:rd(x.mu,3),sd:rd(x.sd,3),p:rd(p[i]),ps:rd(ps[i]),s:rd(Q[i].s),e:rd(Q[i].e,3),q:resid(r,h.num,Xs[i]),q2:sim2(r,h.num,Xs[i]),why:why(Xs[i],coef),last:lastRace(h,r),...(o=>({ov:o.l,...(o.bad?{bad:1}:{})}))(over(h,r)),...(w=>w?{wet:w}:{})(wet(h,r))}:{})}})}});
// 予想の記録：発走前に出したものだけを残し、結果が出たら答えを書き足す
const L=new Map(log.map(x=>[x.k,x]));
for(const r of out)if(r.date===today){const a=r.runners.filter(h=>h.p).sort((x,y)=>y.p-x.p);const t=r.post&&/^\d{3,4}$/.test(r.post)?r.post.padStart(4,'0'):'0000';if(now.toISOString().slice(11,16).replace(':','')<t&&a.length>1)L.set(r.key,{k:r.key,...(r.c?{}:{l:1}),t:stamp,n:a.map(h=>h.num),p:a.map(h=>h.p),s:[...a].sort((x,y)=>y.ps-x.ps).map(h=>[h.num,h.ps]),b:Object.fromEntries(Object.entries(r.pick).map(([t,v])=>[t,v.map(y=>y[0])])),c:r.c,q:a.filter(h=>h.q).map(h=>[h.num,...h.q]),i:r.runners.filter(h=>h.p&&h.q2).map(h=>[h.num,h.e,...h.q2]),o2:r.runners.filter(h=>h.p&&h.bad).map(h=>h.num)})}
// 中穴狙いは朝にはオッズがないので、全レースが終わったあと、締め切り時のオッズで朝の予想から買い目を決めて記録する
const lv={r:{},t:''};for(const f of fs.existsSync('live')?fs.readdirSync('live'):[]){const j=read('live/'+f,{r:{},t:''});if(j.t.slice(0,10)!==today)continue;for(const k in j.r)lv.r[k]={...j.r[k],T:j.t}}
// 発走45分前からの単勝オッズの動きを、日ごとに残す（買った後にどれだけ下がるかの検証用）
{const h={};for(const f of fs.existsSync('live')?fs.readdirSync('live'):[]){const j=read('live/'+f,{});if(j.t?.slice(0,10)===today)Object.assign(h,j.h)}if(Object.keys(h).length){fs.mkdirSync('../hist',{recursive:true});fs.writeFileSync(`../hist/${today}.json.gz`,require('zlib').gzipSync(JSON.stringify(h)))}
 const c=read('live/note2.json',{});if(c.t?.slice(0,10)===today&&Object.keys(c.c||{}).length)fs.writeFileSync(`../hist/${today}-b.json.gz`,require('zlib').gzipSync(JSON.stringify(c.c)))}
const end=k=>{const r=out.find(x=>x.key===k);return r&&/^\d{3,4}$/.test(r.post)?r.post.padStart(4,'0'):'9999'};
for(const x of L.values())if((x.c||x.l)&&lv.r[x.k]&&lv.r[x.k].T.slice(11).replace(':','')>=end(x.k)){const o=lv.r[x.k];if(!o.s||!o.t)continue;
  if(x.q){const H=x.q.filter(y=>o.s[y[0]]).map(y=>({num:y[0],rs:y[1],sty:y[2],gt:y[3],r2:y[4]})),E=S.winv(H,o,null),CB=S.combo(H,o),C=S.multi(CB);if(E){if(CB)x.b.h=Object.entries(CB.三連複).filter(([,y])=>y.ev>=.9&&y.o>=200).map(y=>y[0]);x.b.f=S.wins(E).map(y=>'s:'+y.k);x.b.y=C.filter(y=>y.t==='三連複').map(y=>y.k);x.b.z=C.filter(y=>y.t==='三連単').map(y=>y.k)}delete x.q} // 期待値で買う目（単勝・三連複・三連単）
  if(x.i){const H=x.i.filter(y=>o.s[y[0]]).map(y=>({num:y[0],e:y[1],q2:y.slice(2)})),n=H.length,V=V2(x.k.split('|')[1]);if(V&&n>=5&&n===x.s.filter(y=>o.s[y[0]]).length){V.c=S2;const P=S.prep2(H,V),U=K.rng(9),w=Array(n).fill(0),T=new Map(),m=10000;for(let i=0;i<m;i++){const v=S.run2(P,V,U,{}).f,t=v.map((_,j)=>j).sort((a,b)=>v[b]-v[a]);w[t[0]]++;const k=t[0]*10000+(t[1]+1)*100+t[2]+1;T.set(k,(T.get(k)||0)+1)}const y=S.simbuys(T,m,w.map(a=>a/m),H.map(h=>h.num),o);if(y)x.b.i=y.map(z=>({単勝:'s:',三連複:'t:',三連単:'x:'})[z.t]+z.k)}delete x.i} // シミュレーションだけの買い目（別に記録）
  {const g=x.s.filter(([n])=>o.s[n]),t=g.reduce((a,y)=>a+y[1],0),E=S.value(g.map(y=>Math.max(y[1]/t,1e-4)),g.map(y=>y[0]),o);if(E)x.b.e=S.buys(E,!x.l,{w:g.map(y=>y[1]),nums:g.map(y=>y[0]),s:o.s,skip:new Set((out.find(y=>y.key===x.k)?.runners||[]).filter(h=>h.bad||h.ov?.length).map(h=>h.num))}).map(y=>({単勝:'s:',馬単:'u:',馬連:'q:'})[y.t]+y.k)} // 比較用：前の式
  if(x.l){const v=S.skew(o.s,o.x);x.b.v=Object.keys(v).filter(n=>S.cheap(v[n],o.s[n]));delete x.l;delete x.o2;delete x.r;continue} // 南関以外は、中穴狙いの過去の回収率が72%だったので出さない
  const {stage}=gp(x.k.split('|')[1]);let ai=x.s,c3=x.c;
  if(x.n.some(n=>!o.s[n])){const g=out.find(y=>y.key===x.k).runners.filter(h=>h.p&&o.s[h.num]),n=g.length;if(n<4)continue;const P1=S.prep(g.map((h,i)=>({s:h.s,e:h.e,g:i/(n-1)})),stage),U=K.rng(9),w=Array(n).fill(0),T=new Map();for(let i=0;i<10000;i++){const v=S.run(P1,stage,U,{}).f,t=v.map((_,j)=>j).sort((a,b)=>v[b]-v[a]);w[t[0]]++;const k=t[0]*10000+(t[1]+1)*100+t[2]+1;T.set(k,(T.get(k)||0)+1)}ai=g.map((h,i)=>[h.num,w[i]/10000]);c3=K.tickets({T,m:10000},g.map(h=>h.num)).三連複} // 取消が出たレースは、画面と同じく取消馬を抜いて走らせ直す
  const m=S.mid(ai.filter(([n])=>o.s[n]).map(([n,p])=>({num:n,ai:p,odds:o.s[n],bad:x.o2.includes(n)})),c3,o.t);const v=S.skew(o.s,o.x);x.b.v=Object.keys(v).filter(n=>S.cheap(v[n],o.s[n]));if(m){x.b.m=m.c.map(y=>y.k);delete x.c;delete x.o2;delete x.r}}
for(const x of L.values())if(!x.w&&pay[x.k])x.w=pay[x.k];
// 推奨買い目の答え合わせ（取消・除外の馬を含む目は返還として100円に数える）
const dn=new Map(done.map(r=>[r.key,new Set(r.runners.filter(h=>h.out).map(h=>h.num))]));
for(const x of L.values())if(x.b&&!x.r&&combo[x.k]){const o=dn.get(x.k)||new Set();x.r=Object.fromEntries(Object.entries(x.b).map(([t,v])=>[t,[v.length*100,v.reduce((s,k)=>s+(k.replace(/^.:/,'').split('-').some(n=>o.has(+n))?100:t==='v'?pay[x.k]?.[k]||0:t==='e'||t==='f'||t==='i'?(k[0]==='s'?pay[x.k]?.[k.slice(2)]:combo[x.k][k[0]]?.[k.slice(2)])||0:combo[x.k][t==='m'||t==='y'||t==='h'?'t':t==='z'?'x':t]?.[k]||0),0)]]).filter(y=>!'mvefyzhi'.includes(y[0])||y[1][0]))}
const nl=[...L.values()].sort((a,b)=>a.k<b.k?-1:1),lastDay=done.at(-1).date;
fs.writeFileSync('../site/log.json','['+nl.map(x=>JSON.stringify(x)).join(',\n')+']');
fs.writeFileSync('../site/data.json',JSON.stringify({updated:stamp,today,last:lastDay,used:done.length,ab:NK.coef.ab,stage:NK.stage,o:{ab:OT.coef.ab,stage:OT.stage},sim2:{c:{k:S2.k,lam:S2.lam,gam:S2.gam,q1:S2.q1,q4:S2.q4,qy:S2.qy},v:Object.fromEntries([...new Set(out.map(r=>r.venue))].map(v=>[v,V2(v)]))},vs:Object.fromEntries([...new Set(out.map(r=>r.venue))].map(v=>[v,gp(v).stage])),trend,trained:NK.coef.trained,races:out}));
fs.writeFileSync('../site/horses.json',JSON.stringify(horses));
const mark=['◎','○','▲'],T=out.filter(r=>r.date===today),top=x=>x.s?x.s[0][0]:x.n[0],ans=nl.filter(x=>x.w),hit=ans.filter(x=>x.w[top(x)]);
fs.writeFileSync('summary.txt',[`today=${today} updated=${stamp} last_result=${lastDay} races_today=${T.length} horses=${horses.length}`,...T.map(r=>{const a=r.runners.filter(h=>h.p).sort((x,y)=>y.ps-x.ps).slice(0,3);return`${r.venue}${r.no}R ${r.post.replace(/(\d\d)$/,':$1')} ${r.dist}m ${'★'.repeat([.25,.35,.45,.6].filter(x=>a[0].ps>=x).length+1)} `+a.map((h,i)=>`${mark[i]}${h.num} ${h.horse} ${(h.ps*100).toFixed(0)}%`).join(' ')}),`record: races=${ans.length} top1_hits=${hit.length} return=${ans.length?(hit.reduce((s,x)=>s+x.w[top(x)],0)/ans.length).toFixed(1)+'%':'-'}`].join('\n'));
const bad=out.filter(r=>r.runners.filter(h=>h.p).length<2||Math.abs(r.runners.reduce((s,h)=>s+(h.p||0),0)-1)>.02);if(bad.length>3||horses.length<500)throw Error('点検で異常: '+bad.length+' races, horses '+horses.length);
console.log(fs.readFileSync('summary.txt','utf8'));

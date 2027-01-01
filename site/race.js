// 展開シミュレーション：ペースを引く → 最初のコーナー → 4コーナー → ゴール。係数は過去の通過順とラップから推定（ブラウザでもNodeでも動く）
(function(root){
  const dm=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return a.map(x=>x-m)};
  const paceX=H=>{const e=H.map(h=>h.e??0.5).sort((a,b)=>a-b),n=e.length;return[1,e.filter(x=>x<.15).length,e.filter(x=>x<.3).length/n,e[0],e[1]??e[0],n/10]};
  // h: {s:実力(2段目のスコア), e:先行力(近3走の通過率。小さいほど前), g:枠順0〜1}
  function prep(H,C){const z=C&&C.pw?paceX(H).reduce((t,x,i)=>t+x*C.pw[i],0):0;return{s:dm(H.map(h=>h.s)),e:dm(H.map(h=>h.e??0.5)),g:dm(H.map(h=>h.g)),z}}
  const rank=v=>{const o=v.map((_,i)=>i).sort((a,b)=>v[a]-v[b]),r=Array(v.length);o.forEach((i,k)=>{r[i]=v.length>1?k/(v.length-1):0});return r};
  // 1回走らせる。U=0〜1乱数。opt.z=ペースを固定(+速い −遅い), opt.front=前残りの強さ, opt.inn=内有利の強さ（どちらも「その日の馬場のばらつき」何個ぶんか）
  function run(P,C,U,opt){const n=P.s.length,o=opt||{},pick=q=>q[Math.floor(U()*q.length)];
    const z=o.z??(P.z+C.zs*Math.sqrt(-2*Math.log(1-U()))*Math.cos(2*Math.PI*U())),fr=(o.front||0)*C.uf,inn=(o.inn||0)*C.ug;
    const r1=rank(P.s.map((s,i)=>C.a[0]*P.e[i]+C.a[1]*s+C.a[2]*P.g[i]+pick(C.r1))),d1=dm(r1);
    const r4=rank(P.s.map((s,i)=>C.b[0]*d1[i]+C.b[1]*s+C.b[2]*P.e[i]+pick(C.r4))),d4=dm(r4);
    const f=P.s.map((s,i)=>C.c[0]*s+C.c[1]*d4[i]+C.c[2]*d1[i]+C.c[3]*d1[i]*z-fr*d1[i]-inn*P.g[i]+pick(C.rf));
    return{r1,r4,f,z}}
  // その日の終わったレースから馬場の偏りを推定（単位は「日ごとのばらつき」何個ぶんか。少ないレース数では0に寄せる）
  // R: [{s,g,p1,p4,y}] 実力・枠順・最初のコーナーと4コーナーの位置(0〜1)・走りの良さ(1600m換算秒、速いほど大)
  function bias(R,C){const m=C.rf.reduce((x,y)=>x+y,0)/C.rf.length,v=C.rf.reduce((x,y)=>x+(y-m)**2,0)/C.rf.length/(C.lam||.7)**2;let a=v/C.uf**2,b=0,c=v/C.ug**2,d=0;
    for(const r of R){const s=dm(r.s),g=dm(r.g),p1=dm(r.p1),p4=dm(r.p4),y=dm(r.y);for(let i=0;i<s.length;i++){const e=y[i]-(C.c[0]*s[i]+C.c[1]*p4[i]+C.c[2]*p1[i]);a+=p1[i]**2;b-=p1[i]*e;c+=g[i]**2;d-=g[i]*e}}
    return{front:b/a/C.uf,inn:d/c/C.ug,n:R.length}}
  // 中穴狙い：三連複15〜100倍・AIの確率4%以上で、オッズより高く評価した馬（3番人気以下）を含む目を、割安な順に全部
  // H: [{num, ai:AIの勝率, odds:単勝, bad:買われすぎの印が2つ以上}], T: [[組番, 確率]], O: {組番: オッズ}
  function mid(H,T,O){if(!O||H.some(h=>!(h.odds>=1)))return null;const t=H.reduce((s,h)=>s+1/h.odds,0),ord=[...H].sort((a,b)=>a.odds-b.odds),und=new Map(),bad=new Set(H.filter(h=>h.bad).map(h=>h.num)),live=new Set(H.map(h=>h.num));
    ord.forEach((h,i)=>{const mk=1/h.odds/t;if(i>=2&&h.ai>=.05&&h.ai/mk>=1.3&&!h.bad)und.set(h.num,{ai:h.ai,mk})});
    const c=T.map(([k,p])=>({k,p,o:O[k],n:k.split('-').map(Number)})).filter(x=>x.o>=15&&x.o<100&&x.p>=.04&&x.p*x.o>=1&&x.n.every(n=>live.has(n)&&!bad.has(n))&&x.n.some(n=>und.has(n))).sort((a,b)=>b.p*b.o-a.p*a.o); // 点数の上限はなし。確率4%未満の目は回収率が70〜80%台に落ちるので、そこで切る
    return{c,und:[...und].filter(([n])=>c.some(x=>x.n.includes(n))).map(([num,v])=>({num,...v}))}}
  // 単勝と三連単のずれ：三連単オッズが見込む勝率 ÷ 単勝オッズが見込む勝率。1より大きいほど単勝が割安
  function skew(s,x){if(!s||!x)return{};const N=Object.keys(s),n=N.length,K=Object.keys(x);if(n<5||K.length<.7*n*(n-1)*(n-2))return{};const t=N.reduce((a,k)=>a+1/s[k],0),m={};let q=0;for(const k of K){const a=k.split('-')[0];if(!(a in s))continue;m[a]=(m[a]||0)+1/x[k];q+=1/x[k]}
    return Object.fromEntries(N.map(k=>[k,(m[k]||0)/q/(1/s[k]/t)]))}
  const cheap=(v,o)=>v>=1.15&&o<30,dear=v=>v<.8;
  // 期待値：AIの勝率・三連単の売れ方・その券種のオッズを混ぜて確率を出す（重みは2026年3〜12月の全国11,745レースから。並びは logAI, log三連単, log(1/オッズ), その2乗/10, log三連単の2乗/10）
  // w:勝率 nums:馬番 l:オッズ{s,q,u,t,x} → {券種:{組番:{p,o,ev}}}。三連単が7割以上売れていて、全馬の単勝があるときだけ
  const VB={単勝:['s',[.0611,.7082,.2082,.0817,-.2865]],馬連:['q',[.0982,.5411,.3618,.2411,-.3409]],馬単:['u',[.092,.6183,.2929,.1523,-.2313]],三連複:['t',[.0716,.3046,.6327,.5297,-.567]]};
  function value(w,nums,l){const n=nums.length;if(!l||!l.x||!l.s||n<5||nums.some(k=>!(l.s[k]>=1))||Object.keys(l.x).length<.7*n*(n-1)*(n-2))return null;
    const v=w.map(x=>x**.85),V=v.reduce((a,b)=>a+b,0),A={s:{},q:{},u:{},t:{}},B={s:{},q:{},u:{},t:{}},ad=(o,k,p)=>{o[k]=(o[k]||0)+p},so=a=>a.sort((x,y)=>x-y).join('-');let X=0;
    for(let a=0;a<n;a++)for(let b=0;b<n;b++)if(b!==a)for(let c=0;c<n;c++)if(c!==a&&c!==b){const p=w[a]*v[b]/(V-v[a])*v[c]/(V-v[a]-v[b]),x=nums[a],y=nums[b],z=nums[c],o=l.x[`${x}-${y}-${z}`],i=o>=1?1/o:1e-5,kq=so([x,y]),kt=so([x,y,z]);X+=i;for(const[M,g]of[[A,p],[B,i]]){ad(M.s,x,g);ad(M.u,`${x}-${y}`,g);ad(M.q,kq,g);ad(M.t,kt,g)}}
    const out={};for(const nm in VB){const[t,c]=VB[nm],K=Object.keys(l[t]||{}).filter(k=>A[t][k]>0&&l[t][k]>=1);if(K.length<3)continue;
      const u=K.map(k=>{const a=Math.log(Math.max(A[t][k],1e-7)),x=Math.log(Math.max(B[t][k]/X,1e-7)),o=-Math.log(l[t][k]);return c[0]*a+c[1]*x+c[2]*o+c[3]*o*o/10+c[4]*x*x/10}),m=Math.max(...u),e=u.map(x=>Math.exp(x-m)),S=e.reduce((a,b)=>a+b,0);
      out[nm]=Object.fromEntries(K.map((k,i)=>[k,{p:e[i]/S,o:l[t][k],ev:e[i]/S*l[t][k]}]))}
    return out}
  // 期待値で買う目：期待値0.9以上を点数の上限なしで全部。それより高いオッズは期待値の数字が当てにならなかったので出さない。三連複は回収率76%、南関の馬連は未検証なので対象外
  const VMAX={単勝:40,馬単:15,馬連:15};
  // i:{w:勝率, nums, s:単勝オッズ, skip:買われすぎの印がある馬番}。印のある馬と、AIの勝率が人気の7割に届かない馬を含む目は除く（どちらも前半・後半とも回収率が低かった）
  const buys=(E,nk,i)=>{if(!E)return[];const t0=i.nums.reduce((a,n)=>a+1/i.s[n],0),W=i.w.reduce((a,b)=>a+b,0),no=new Set(i.nums.filter((n,j)=>i.skip.has(n)||i.w[j]/W*i.s[n]*t0<.7));
    return Object.keys(VMAX).filter(t=>E[t]&&!(nk&&t==='馬連')).flatMap(t=>Object.entries(E[t]).filter(([k,x])=>x.ev>=.9&&x.o<VMAX[t]&&!k.split('-').some(n=>no.has(+n))).map(([k,x])=>({t,k,...x}))).sort((a,b)=>b.ev-a.ev)};
  // 単勝の勝率：単勝オッズ・三連単の売れ方・「人気では説明できない強さ」(rs)・当日の馬場×脚質と枠 を混ぜる（重みは2026年3〜12月の全国11,745レース）
  // H:[{num,rs,sty,gt}] l:{s,x} use:{front,inn} → {馬番:{p,o,ev}}
  const MIX=[0.0055, -0.2063, 0.8224, -0.1668, 0.5724, -0.2303, -0.7162];
  function winv(H,l,use){const n=H.length;if(!l||!l.x||!l.s||n<5||H.some(h=>h.rs==null||!(l.s[h.num]>=1))||Object.keys(l.x).length<.7*n*(n-1)*(n-2))return null;
    const nu=new Set(H.map(h=>String(h.num))),I={};let X=0;for(const k in l.x){const a=k.split('-');if(!(l.x[k]>=1)||!a.every(y=>nu.has(y)))continue;const i=1/l.x[k];I[a[0]]=(I[a[0]]||0)+i;X+=i}
    const u=H.map(h=>{const o=-Math.log(l.s[h.num]),x=Math.log(Math.max((I[h.num]||0)/X,1e-8));return MIX[0]*o+MIX[1]*o*o/10+MIX[2]*x+MIX[3]*x*x/10+MIX[4]*h.rs+(use?MIX[5]*use.front*h.sty+MIX[6]*use.inn*h.gt:0)}),m=Math.max(...u),e=u.map(x=>Math.exp(x-m)),S=e.reduce((a,b)=>a+b,0);
    return Object.fromEntries(H.map((h,i)=>[h.num,{p:e[i]/S,o:l.s[h.num],ev:e[i]/S*l.s[h.num]}]))}
  // 期待値で買う目：単勝で期待値1以上、100倍未満を全部
  const wins=E=>E?Object.entries(E).filter(([,x])=>x.ev>=1&&x.o<100).map(([k,x])=>({t:'単勝',k,...x})).sort((a,b)=>b.ev-a.ev):[];
  // 三連複・三連単：1着の力(rs)と2・3着の力(r2)を、三連単の売れ方・その券種のオッズに足して確率を出す
  const TK={"t": [0.4789, 0.1307, 0.2656, 0.6182, 0.4355, -0.5158], "x": [0.5933, 0.2933, 0.2343, -0.0162, 0.9838, 0.0015, -0.0143]};
  function combo(H,l){const n=H.length;if(!l||!l.x||!l.t||n<5||H.some(h=>h.rs==null||h.r2==null||!(l.s?.[h.num]>=1))||Object.keys(l.x).length<.7*n*(n-1)*(n-2))return null;
    const T={},x3={};let X=0;for(let a=0;a<n;a++)for(let b=0;b<n;b++)if(b!==a)for(let c=0;c<n;c++)if(c!==a&&c!==b){const A=H[a],B=H[b],C=H[c],k=`${A.num}-${B.num}-${C.num}`,o=l.x[k],i=o>=1?1/o:1e-5,kt=[A.num,B.num,C.num].sort((x,y)=>x-y).join('-');X+=i;(T[kt]=T[kt]||{i:0,f:[A.rs+B.rs+C.rs,A.r2+B.r2+C.r2]}).i+=i;x3[k]={i,f:[A.rs,B.r2,C.r2]}}
    const go=(M,od,w)=>{const K=Object.keys(M).filter(k=>od[k]>=1),m=w.length-4,u=K.map(k=>{const x=Math.log(Math.max(M[k].i/X,1e-8)),o=-Math.log(od[k]);return M[k].f.reduce((s,f,j)=>s+f*w[j],0)+w[m]*x+w[m+1]*o+w[m+2]*o*o/10+w[m+3]*x*x/10}),t=Math.max(...u),e=u.map(x=>Math.exp(x-t)),S=e.reduce((a,b)=>a+b,0);return Object.fromEntries(K.map((k,i)=>[k,{p:e[i]/S,o:od[k],ev:e[i]/S*od[k]}]))};
    return{三連複:go(T,l.t,TK.t),三連単:go(x3,l.x,TK.x)}}
  // 買う目：三連複・三連単とも期待値（確率×オッズ）1以上、50倍未満を全部
  const multi=C=>C?['三連複','三連単'].flatMap(t=>Object.entries(C[t]).filter(([,x])=>x.ev>=1&&x.o<50).map(([k,x])=>({t,k,...x})).sort((a,b)=>b.ev-a.ev)):[];
  // ---- 細かい展開シミュレーション（2027年1月〜）：オッズは使わない。馬ごとのムラ、逃げ馬の競り合い、位置を取れなかった逃げ馬、外を回る損、上がりの速さとペースを入れる ----
  // H:[{e:先行力, q2:[実力, 走りのばらつき, 走数, 間隔, 上がり, 4角からの伸び]}] V:{...その競馬場の係数, c:全体の係数, uf, ug}
  function prep2(H,V){const n=H.length,c=V.c,col=j=>dm(H.map(h=>h.q2[j])),dot=(a,b)=>a.reduce((t,x,i)=>t+x*b[i],0),e=H.map(h=>h.e??.5),E=dm(e),G=dm(H.map((_,i)=>n>1?i/(n-1):0)),s=col(0),SD=col(1).map(x=>x/c.k[0]),L3=col(4).map(x=>x/c.k[1]),TR=col(5).map(x=>x/c.k[2]),N=col(2),Rr=col(3),
      FR=e.map(x=>x<.25?1:0),nf=FR.reduce((a,b)=>a+b,0),nfr=nf/n*5-1,F1=dm(FR),F2=dm(FR.map((x,i)=>x*G[i])),es=[...e].sort((a,b)=>a-b);
    const fs=i=>[1,SD[i],N[i],Rr[i],E[i],Math.abs(E[i]),s[i],L3[i],G[i],n/10-1],sg=b=>H.map((_,i)=>Math.exp(dot(fs(i),b)));
    return{v2:1,n,s,E,G,L3,FR,nf,nfr,pz:dot([1,e.filter(x=>x<.15).length,e.filter(x=>x<.3).length/n,es[0],es[1]??es[0],es[2]??es[0],n/10],V.pz),zs:V.zs,
      m1:H.map((_,i)=>dot([E[i],s[i],G[i],E[i]*nfr,G[i]*E[i]*2,F1[i],F2[i],L3[i],SD[i]],V.b1)),m4:H.map((_,i)=>dot([s[i],E[i],G[i],L3[i],TR[i]],V.b4)),my:H.map((_,i)=>dot([s[i],SD[i],L3[i],TR[i],G[i],E[i]],V.by)),
      g1:sg(V.g1),g4:sg(V.g4),gy:sg(V.gy).map(x=>x**c.gam*c.lam)}}
  function run2(P,V,U,opt){const{n,s}=P,c=V.c,o=opt||{},pick=q=>q[Math.floor(U()*q.length)],b=V.by,B=V.b4,fr=(o.front||0)*V.uf,inn=(o.inn||0)*V.ug,z=o.z??(P.pz+P.zs*Math.sqrt(-2*Math.log(1-U()))*Math.cos(2*Math.PI*U()));
    const r1=rank(P.m1.map((m,i)=>m+P.g1[i]*pick(c.q1))),d1=r1.map(x=>x-.5),ms=s.reduce((t,x,i)=>t+x*d1[i],0)/n;
    const r4=rank(P.m4.map((m,i)=>m+B[5]*d1[i]+B[6]*d1[i]*z+B[7]*(s[i]*d1[i]-ms)+P.g4[i]*pick(c.q4))),ba=Math.max(P.nf-2,0);
    const f=P.my.map((m,i)=>{const d=d1[i],d4=r4[i]-.5;return m+b[6]*d4+b[7]*d+b[8]*d*z+b[9]*P.L3[i]*z+b[10]*P.FR[i]*Math.max(d-P.E[i],0)+b[11]*(d<-.3?ba:0)+b[12]*s[i]*d4+b[13]*d4*P.nfr-fr*d-inn*P.G[i]+P.gy[i]*pick(c.qy)});
    return{r1,r4,f,z}}
  // シミュレーションの確率だけで出す、期待値（確率×オッズ）1以上の目。単勝100倍未満・三連複と三連単50倍未満（期待値で買う目と同じ条件）
  // T:Map(1着*10000+(2着+1)*100+3着+1 → 回数) m:回数 win:1着の割合
  function simbuys(T,m,win,nums,l){const n=nums.length;if(!l||!l.s||!l.t||!l.x||n<4)return null;const w=win.map(x=>(x*m+.5)/(m+.5*n)),v=w.map(x=>x**.85),W=v.reduce((a,b)=>a+b,0),A=m*.06,t3={},o=[],ad=(t,k,p,od,mx)=>{if(od>=1&&od<mx&&p*od>=1)o.push({t,k,p,o:od,ev:p*od})};
    nums.forEach((x,i)=>ad('単勝',String(x),w[i],l.s[x],100));
    for(let a=0;a<n;a++)for(let b=0;b<n;b++)if(b!==a)for(let c=0;c<n;c++)if(c!==a&&c!==b){const p=((T.get(a*10000+(b+1)*100+c+1)||0)+A*w[a]*v[b]/(W-v[a])*v[c]/(W-v[a]-v[b]))/(m+A),q=[nums[a],nums[b],nums[c]],k=q.join('-'),kt=[...q].sort((x,y)=>x-y).join('-');t3[kt]=(t3[kt]||0)+p;ad('三連単',k,p,l.x[k],50)}
    for(const k in t3)ad('三連複',k,t3[k],l.t[k],50);return o.sort((a,b)=>b.ev-a.ev)}
  // その目のオッズだけが動いたとき、期待値がちょうど1になるオッズ（オッズが下がると確率の見積もりは上がるので、割り算だけでは出せない）。3割下がっても1以上なら null
  function floor(t,o,ev){const c=t==='単勝'?[MIX[0],MIX[1]]:t==='三連複'?[TK.t[3],TK.t[4]]:[TK.x[3]+TK.x[4],TK.x[5]+TK.x[6]],L=-Math.log(o),f=q=>{const M=-Math.log(q);return Math.log(ev)+c[0]*(M-L)+c[1]*(M*M-L*L)/10+(L-M)};if(f(o*.7)>=0)return null;let a=o*.7,b=o;for(let i=0;i<40;i++){const m=(a+b)/2;if(f(m)>=0)b=m;else a=m}return b}
  // 買い目をボックス・流し・フォーメーションにまとめる。余計な目も、二重買いも出さない（全部足すと元の目とぴったり同じ）
  // keys:['2-6-9',…] ord:着順どおりか（三連単） → [{a:[1頭目],b:[2頭目],c:[3頭目],n:点数,k:種類}]
  function forms(keys,ord){const sub=a=>{const o=[];for(let m=1;m<1<<a.length;m++)o.push(a.filter((_,i)=>m>>i&1));return o},K=(a,b,c)=>ord?`${a}-${b}-${c}`:[a,b,c].sort((x,y)=>x-y).join('-'),uq=a=>[...new Set(a)].sort((x,y)=>x-y),same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
    const ex=(A,B,C)=>{const s=new Set();for(const a of A)for(const b of B)if(b!==a)for(const c of C)if(c!==a&&c!==b)s.add(K(a,b,c));return s};
    const cand=R=>{const T=[...R].map(k=>k.split('-').map(Number)),H=uq(T.flat()),o=[],add=(A,B,C)=>{if(!A.length||!B.length||!C.length)return;const s=ex(A,B,C);if(s.size&&[...s].every(k=>R.has(k)))o.push({a:A,b:B,c:C,s,w:A.length+B.length+C.length})};
      const third=(A,B,C)=>C.filter(c=>A.every(a=>B.every(b=>a===b||a===c||b===c||R.has(K(a,b,c))))&&A.some(a=>B.some(b=>a!==b&&a!==c&&b!==c)));
      if(ord){const F=uq(T.map(t=>t[0])),G=uq(T.map(t=>t[1])),Z=uq(T.map(t=>t[2]));for(const A of F.length<=6?sub(F):F.map(x=>[x]))for(const B of G.length<=7?sub(G):G.map(x=>[x]))add(A,B,third(A,B,Z))}
      else{if(H.length<=12)for(const S of sub(H))if(S.length>3)add(S,S,S);for(const a of H){const N=uq(T.filter(t=>t.includes(a)).flat()).filter(x=>x!==a);for(const B of N.length<=9?sub(N):N.map(x=>[x]))add([a],B,third([a],B,N))}}
      return o.sort((x,y)=>y.s.size-x.s.size||x.w-y.w)};
    const go=(R,o)=>{while(R.size){const x=cand(R)[0];o.push(x);x.s.forEach(k=>R.delete(k))}return o},cost=o=>o.length*100+o.reduce((t,x)=>t+x.w,0);let best=null;
    if(keys.length){const seen=new Set(),C0=cand(new Set(keys)).filter(x=>{const q=[...x.s].sort().join();return seen.has(q)?false:seen.add(q)});for(const x of C0.filter((x,i)=>i<16||x.a===x.b)){const R=new Set(keys);x.s.forEach(k=>R.delete(k));const o=go(R,[x]);if(!best||cost(o)<cost(best))best=o}}
    return(best||[]).map(({a,b,c,s})=>{if(!ord&&b.length>c.length)[b,c]=[c,b];const n=s.size,k=n===1?'1点':!ord&&same(a,b)&&same(b,c)?'ボックス':a.length===1&&b.length===1?(ord?'1・2着固定流し':'2頭軸流し'):!ord&&a.length===1&&same(b,c)?'1頭軸流し':'フォーメーション';return{a,b,c,n,k}})}
  root.RaceSim={forms,floor,prep2,run2,simbuys,winv,wins,combo,multi,value,buys,VMAX,skew,cheap,dear,mid,prep,run,rank,dm,paceX,bias};if(typeof module!=='undefined')module.exports=root.RaceSim;
})(typeof self!=='undefined'?self:globalThis);

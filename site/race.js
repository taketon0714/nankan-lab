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
  root.RaceSim={skew,cheap,dear,mid,prep,run,rank,dm,paceX,bias};if(typeof module!=='undefined')module.exports=root.RaceSim;
})(typeof self!=='undefined'?self:globalThis);

// 展開シミュレーション：最初のコーナーの位置 → 4コーナーの位置 → ゴール。係数は過去の通過順から推定（ブラウザでもNodeでも動く）
(function(root){
  const dm=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return a.map(x=>x-m)};
  // h: {s:実力(2段目のスコア), e:先行力(近3走の通過率,平均との差), g:枠順0〜1}
  function prep(H){const s=dm(H.map(h=>h.s)),e=dm(H.map(h=>h.e??0.5)),g=dm(H.map(h=>h.g)),press=H.filter(h=>(h.e??0.5)<0.25).length/H.length;return{s,e,g,press}}
  const rank=v=>{const o=v.map((_,i)=>i).sort((a,b)=>v[a]-v[b]),r=Array(v.length);o.forEach((i,k)=>{r[i]=v.length>1?k/(v.length-1):0});return r};
  // 1回走らせる。N()=標準正規乱数、pick()=0〜1乱数
  function run(P,C,N,U,shift){const n=P.s.length,z=(q)=>q[Math.floor(U()*q.length)];
    const r1=rank(P.s.map((s,i)=>C.a[0]*P.e[i]+C.a[1]*s+C.a[2]*P.g[i]+z(C.r1))),d1=dm(r1);
    const r4=rank(P.s.map((s,i)=>C.b[0]*d1[i]+C.b[1]*s+C.b[2]*P.e[i]+z(C.r4))),d4=dm(r4);
    const f=P.s.map((s,i)=>C.c[0]*s+C.c[1]*d4[i]+C.c[2]*d1[i]+C.c[3]*d1[i]*P.press+z(C.rf)+(shift?shift[i]:0));
    return{r1,r4,f}}
  root.RaceSim={prep,run,rank,dm};if(typeof module!=='undefined')module.exports=root.RaceSim;
})(typeof self!=='undefined'?self:globalThis);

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
  root.RaceSim={prep,run,rank,dm,paceX};if(typeof module!=='undefined')module.exports=root.RaceSim;
})(typeof self!=='undefined'?self:globalThis);

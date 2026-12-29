// 2段目：能力(engine.fit)に近走・先行力・間隔・過去の人気を足した条件付きロジット
const K=require('../site/engine.js');
const NAN=new Set(['大井','船橋','川崎','浦和']);
const OPT={half:120,cap:3,iters:30};
const NAMES=['能力','近3走の最高','前走の指数','騎手','競馬場相性','斤量','先行力','過去の人気','前走着順','休み明け','間隔','出走歴なし','外枠','不確かさ',
  '上がり3F(近3走)','調教師の近況','転厩','騎手の近況','乗り替わりの差','賞金の変化','牝馬','年齢','距離の変化','馬体重(前走比)','馬体重(大きさ)','馬体重の急変'];
function history(races){const m=new Map();for(const r of races){if(!r.done)continue;const n=r.runners.filter(h=>h.finish).length,l=r.runners.filter(h=>h.finish&&h.last3).map(h=>h.last3),a3=l.length>2?l.reduce((x,y)=>x+y,0)/l.length:null;for(const h of r.runners){if(!h.finish&&!h.pop)continue;if(!m.has(h.id))m.set(h.id,[]);m.get(h.id).push({day:r.day,fin:h.finish?(h.finish-1)/Math.max(1,n-1):1,tr:h.trainer,jk:h.jockey,prize:r.prize,dist:r.dist,bw:h.bw,l3:h.finish&&h.last3&&a3?a3-h.last3:null,pop:h.pop?(h.pop-1)/Math.max(1,n-1):null,pos:h.pos})}}return m}
// 騎手・調教師の直近180日の着順成績（人気との差。少ない人は0に寄せる）
function people(races){const P={jockey:new Map(),trainer:new Map()};for(const r of races){if(!r.done)continue;const n=r.runners.filter(h=>h.finish).length;for(const h of r.runners)if(h.finish&&h.pop)for(const k in P){const id=h[k];if(!id)continue;if(!P[k].has(id))P[k].set(id,[]);P[k].get(id).push([r.day,(h.pop-h.finish)/Math.max(1,n-1),.5-(h.finish-1)/Math.max(1,n-1)])}}return P}
function form(P,k,id,day){const a=P[k].get(id);if(!a)return null;let s=0,c=0;for(let i=a.length-1;i>=0;i--){if(a[i][0]>=day)continue;if(day-a[i][0]>180)break;s+=a[i][2];c++}return s/(c+30)}
function figures(f){const g=Array.from({length:f.H.size},()=>[]);for(const o of f.obs)g[o.h].push(o.y-f.e.c[o.c]-f.e.d[o.d]-f.e.r[o.r]);return g}
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
function features(f,fig,hist,r,P){
  const L=K.rate(f,r),n=L.length;
  const X=L.map((x,i)=>{const h=x.run,past=(hist.get(h.id)||[]).filter(p=>p.day<r.day),l3=past.slice(-3),last=past[past.length-1],g=x.seen?fig[f.H.get(h.id)].slice(-3):[],gap=last?r.day-last.day:null;
    return [x.ab,g.length?Math.max(...g):null,g.length?g[g.length-1]:null,x.joc,x.ven,h.weight?h.weight-56:0,mean(l3.map(p=>p.pos).filter(v=>v!=null)),mean(l3.map(p=>p.pop).filter(v=>v!=null)),last?last.fin:null,gap!=null&&gap>90?1:0,gap!=null?Math.log(Math.min(gap,90)):null,x.seen?0:1,n>1?i/(n-1):0,Math.sqrt(x.abVar),
      mean(l3.map(p=>p.l3).filter(v=>v!=null)),form(P,'trainer',h.trainer,r.day),last&&last.tr!==h.trainer?1:0,form(P,'jockey',h.jockey,r.day),last&&last.jk!==h.jockey?(form(P,'jockey',h.jockey,r.day)??0)-(form(P,'jockey',last.jk,r.day)??0):0,
      last&&last.prize&&r.prize?Math.max(-1.5,Math.min(1.5,Math.log(r.prize/last.prize))):null,h.sex==='牝'?1:0,h.age,last?Math.abs(r.dist-last.dist)/400:null,
      h.bw&&last&&last.bw?(h.bw-last.bw)/10:null,h.bw?(h.bw-470)/30:null,h.bw&&last&&last.bw&&Math.abs(h.bw-last.bw)>=12?1:0]});
  for(let k=0;k<X[0].length;k++){const m=mean(X.map(v=>v[k]).filter(v=>v!=null))??0;for(const v of X)v[k]=(v[k]??m)-m}
  return {L,X}
}
function softmax(u){const m=Math.max(...u),e=u.map(x=>Math.exp(x-m)),s=e.reduce((a,b)=>a+b,0);return e.map(x=>Math.max(1e-4,x/s))}
const score=(X,b)=>softmax(X.map(v=>v.reduce((s,x,k)=>s+x*b[k],0)));
function solve(A,g){const n=g.length,M=A.map((r,i)=>[...r,g[i]]);for(let i=0;i<n;i++){let p=i;for(let j=i+1;j<n;j++)if(Math.abs(M[j][i])>Math.abs(M[p][i]))p=j;[M[i],M[p]]=[M[p],M[i]];for(let j=0;j<n;j++)if(j!==i){const c=M[j][i]/M[i][i];for(let k=i;k<=n;k++)M[j][k]-=c*M[i][k]}}return M.map((r,i)=>r[n]/r[i])}
function logit(D,ridge=2){const k=D[0].X[0].length;let b=Array(k).fill(0);for(let it=0;it<25;it++){const g=b.map(x=>-ridge*x),A=Array.from({length:k},(_,i)=>Array.from({length:k},(_,j)=>i===j?ridge:0));for(const r of D){const p=score(r.X,b),m=Array(k).fill(0);r.X.forEach((v,i)=>{for(let a=0;a<k;a++)m[a]+=p[i]*v[a]});for(let a=0;a<k;a++)g[a]+=r.X[r.w][a]-m[a];r.X.forEach((v,i)=>{for(let a=0;a<k;a++)for(let c=0;c<=a;c++)A[a][c]+=p[i]*(v[a]-m[a])*(v[c]-m[c])})}for(let a=0;a<k;a++)for(let c=0;c<a;c++)A[c][a]=A[a][c];const d=solve(A,g);b=b.map((x,i)=>x+d[i]);if(Math.max(...d.map(Math.abs))<1e-6)break}return b}
module.exports={K,NAN,OPT,NAMES,history,people,form,figures,features,score,logit};

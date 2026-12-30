// 買い目チェック：打った文から、式別・馬番・オッズ・聞きたいことを読み取る（ブラウザでもNodeでも動く）
(function(root){
  const NEED={単勝:1,複勝:1,馬連:2,ワイド:2,馬単:2,三連複:3,三連単:3},ORD=t=>t==='馬単'||t==='三連単';
  const so=a=>[...a].sort((x,y)=>x-y);
  // H: [{num, horse}]（除外した馬も含む全頭）。返り値：{say:一言だけ返す} / {ask:聞きたいこと, nums} / {bets:[{t,k:[組番]}], odds}
  function parse(text,H){
    let s=String(text||'').replace(/[①-⑳]/g,c=>` ${c.charCodeAt(0)-9311} `).normalize('NFKC').replace(/[ァ-ヶ]\s(?=[ァ-ヶ])/g,x=>x[0]).trim();const race=+(s.match(/(\d{1,2})\s*(?:R|レース)/i)||[])[1]||null;
    s=s.replace(/\d{1,2}\s*(?:R|レース)/ig,' ').replace(/\d+\s*(?:円|点|%|番人気|人気)/g,' ').replace(/[1-3]\s*着\s*(?:以内|内)?/g,x=>/内/.test(x)?' 着内 ':' ');
    const om=s.match(/(\d+(?:\.\d+)?)\s*倍/),odds=om&&+om[1]>=1?+om[1]:null;s=s.replace(/\d+(?:\.\d+)?\s*倍/g,' ');
    let t=null;for(const[re,n]of[[/[3三]連単/,'三連単'],[/[3三]連(?:複|福)/,'三連複'],[/馬単/,'馬単'],[/馬連|馬複/,'馬連'],[/ワイド/,'ワイド'],[/単勝/,'単勝'],[/複勝/,'複勝']])if(re.test(s)){t=t||n;s=s.replace(new RegExp(re,'g'),' ')}
    if(/枠連|枠単/.test(s))return{race,say:'枠連・枠単には対応していません。馬番で聞いてください。'};
    // 馬名（前方の3文字以上が合えば、1頭に決まるときだけ）
    for(const h of[...H].sort((a,b)=>b.horse.length-a.horse.length))s=s.split(h.horse).join(` ${h.num} `);
    s=s.replace(/[ァ-ヴー]{3,}/g,w=>{const m=H.filter(h=>h.horse.startsWith(w));return m.length===1?` ${m[0].num} `:/^(?:ボックス|フォーメーション|オッズ|レース|ペース|ハイペース|スローペース|スロー)$/.test(w)?w:` ?${w} `});
    const un=(s.match(/\?([ァ-ヴー]{3,})/)||[])[1];
    const all=[...new Set((s.match(/\d+/g)||[]).map(Number))],bad=all.filter(n=>!H.some(h=>h.num===n));
    if(bad.length)return{race,say:`${bad.join('番、')}番の馬はこのレースにいません。`};
    if(un&&!all.length)return{race,say:`「${un}」という馬は、このレースに見つかりません。馬番でも聞けます。`};
    if(!all.length){
      if(/荒れ|波乱|堅い|固い|堅そう|万馬券/.test(s))return{race,ask:'波乱'};if(/穴/.test(s))return{race,ask:'穴'};if(/危険|危ない|買われすぎ|消し/.test(s))return{race,ask:'危険'};if(/展開|ペース|逃げ|前残り|差し/.test(s))return{race,ask:'展開'};if(/おすすめ|オススメ|お勧め|推奨|何(?:を|が)?(?:買|い)|どれ|本命|軸/.test(s))return{race,ask:'推奨'};
      return race&&!s.replace(/[のはをがで?\s]/g,'')?{race,ask:'推奨'}:{race,say:null}}
    if(!t&&all.length>=2&&/どっち|どちら|どれ|比べ|比較/.test(s))return{race,ask:'比較',nums:all};
    const box=/box|ボックス/i.test(s)||/[⇔⇄↔]/.test(s),ax=/軸|流し|ながし|から/.test(s);
    // 区切り：「-」「→」「から」で着順の枠、「,」「、」「と」や空白で同じ枠の中の馬
    let g=s.replace(/[⇔⇄↔]/g,',').replace(/から|軸/g,'>').replace(/[-‐‑–—―−ー→⇒>＞]+/g,'>').split('>').map(x=>[...new Set((x.match(/\d+/g)||[]).map(Number))]).filter(x=>x.length);
    if(ax&&g.length===1&&all.length>1)g=[[all[0]],all.slice(1)];
    if(all.length===1){if(t&&NEED[t]>1)return{race,say:`${t}は${NEED[t]}頭必要です。相手の馬番も入れてください。`};return t?{race,bets:[{t,k:[String(all[0])]}],odds}:{race,ask:'馬',nums:all,odds}}
    if(!t)t=g.length===2&&!ax?'馬連':g.length===1&&all.length===2?'馬連':'三連複';
    const n=NEED[t],K=new Set(),put=a=>{if(new Set(a).size===n)K.add((ORD(t)?a:so(a)).join('-'))};
    const rec=(P,a)=>{if(a.length===P.length)return put(a);for(const x of P[a.length])if(!a.includes(x))rec(P,[...a,x])};
    if(n===1)all.forEach(x=>put([x]));
    else if(all.length<n)return{race,say:`${t}は${n}頭必要です。あと${n-all.length}頭入れてください。`};
    else if(box)rec(Array(n).fill(all),[]);
    else if(g.length===n)rec(g,[]);
    else if(g.length===1){if(all.length===n)put(all);else rec(Array(n).fill(all),[])}
    else if(g.length===2&&n===3)g[0].length===2?rec([[g[0][0]],[g[0][1]],g[1]],[]):rec([g[0],g[1],g[1]],[]);
    else return{race,say:`${t}は${n}頭の組み合わせです。「${ORD(t)?all.slice(0,n).join('→'):all.slice(0,n).join('-')}」のように入れてください。`};
    if(!K.size)return{race,say:'同じ馬が重なっていて、組み合わせになりません。'};
    return{race,bets:[{t,k:[...K]}],odds:K.size===1?odds:null}}
  root.Ask={parse,NEED,ORD};if(typeof module!=='undefined')module.exports=root.Ask;
})(typeof self!=='undefined'?self:globalThis);

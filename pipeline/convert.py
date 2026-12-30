# 公式ZIP → サイト用CSV。使い方: python3 -I convert.py <zipフォルダ> <出力csv> [all]
import zipfile,csv,io,sys,glob,os
src,out=sys.argv[1:3]; ALL=len(sys.argv)>3
N={'大井','船橋','川崎','浦和'}
def rows(f,k):
    z=zipfile.ZipFile(f)
    for i in z.namelist():
        if k in i: yield from csv.DictReader(io.TextIOWrapper(z.open(i),'utf-8-sig',newline=''))
def odds_rows(f):  # 巨大なので単勝だけ拾う
    z=zipfile.ZipFile(f)
    for i in z.namelist():
        for l in io.TextIOWrapper(z.open(i),'utf-8-sig',newline=''):
            if ',単勝,' in l: yield l.rstrip('\r\n').split(',')
R,H,O={},{},{}
# 月次→当日の順に読み、新しいファイルで上書き
fs=sorted(glob.glob(src+'/race_*.zip'))+sorted(glob.glob(src+'/daily*race*.zip'))
for f in fs:
    for r in rows(f,'racelist'):
        v=r['競馬場'].strip()
        if v.startswith('帯広') or r['芝ダート区分']!='ダート' or not(ALL or v in N): continue
        R[v,r['競走年月日'],int(r['レース番号'])]=r
    for h in rows(f,'horselist'):
        k=h['競馬場'].strip(),h['競走年月日'],int(h['レース番号'])
        if k in R:
            old=H.get(k+(int(h['馬番']),))
            if old and old['着順'] and not h['着順']: continue
            H[k+(int(h['馬番']),)]=h
for f in sorted(glob.glob(src+'/odds_*.zip'))+sorted(glob.glob(src+'/daily*odds*.zip')):
    for c in odds_rows(f):
        try:
            if float(c[7])>=1: O[c[0].strip(),c[1],int(c[2]),int(c[4])]=c[7]
        except ValueError: pass
last=max(k[1] for k,h in H.items() if h['着順'])
done={k[:3] for k,h in H.items() if h['着順']}
w=csv.writer(open(out,'w',encoding='utf-8',newline=''),lineterminator='\n')
w.writerow('日付,競馬場,レース番号,発走,距離,回り,馬場状態,クラス,枠番,馬番,馬名,馬ID,騎手,斤量,着順,走破タイム,単勝オッズ,人気,通過率,馬体重,増減,上がり,調教師,性,齢,賞金,四角率,レース上がり'.split(','))
import re
def early(r,last=False):
    cs=[r.get(f'コーナー通過順{j}') or '' for j in range(1,9)]; cs=[c for c in cs if c]
    s=(cs[-1] if last else cs[0]) if cs else ''; o=[int(x) for x in re.findall(r'\d+',s)]; m=len(o)
    return {u:round(i/(m-1),2) for i,u in enumerate(o)} if m>2 else {}
E={k:early(r) for k,r in R.items()}; E4={k:early(r,True) for k,r in R.items()}
n=0
for k in sorted(H,key=lambda k:(k[1],k[0],k[2],k[3])):
    h,r=H[k],R[k[:3]]
    if k[:3] not in done and k[1]<last: continue   # 開催中止など
    t=h['タイム'].strip(); t='%.1f'%(int(t[:-3] or 0)*60+int(t[-3:])/10) if t.isdigit() else ''
    name=h['馬名'].strip().replace('　','')
    fin=h['着順'].strip() or {'出走取消':'取消','競走除外':'除外','競走中止':'中止'}.get(h['着差'].strip(),h['着差'].strip())
    w.writerow([k[1],k[0],k[2],r['発走時刻'],r['距離'],r['回り'],r['馬場'],r['レース名'].strip(),h['枠番'],k[3],name,name+h['生年月日'][2:4],h['騎手名'].strip(),h['負担重量'],fin,t,O.get(k,''),h['人気'].strip(),E[k[:3]].get(k[3],''),h['馬体重'].strip(),h['馬体重増減'].strip().replace('+',''),h['上がり3F'].strip(),h['調教師'].strip()+'/'+h['調教師所属'].strip(),h['性'].strip(),h['齢'].strip(),r['1着賞金(円)'].strip(),E4[k[:3]].get(k[3],''),r['上がり3F'].strip()]); n+=1
print(n,'rows',len({k[:3] for k in H}),'races last result',last,'odds',len(O))

# 単勝の払戻（予想の答え合わせ用）
import json
P={}
for f in fs:
    for r in rows(f,'payback'):
        if not r['競馬場'].startswith('帯広') and r['単勝組番'].strip().isdigit():
            k='%s-%s-%s|%s|%d'%(r['競走年月日'][:4],r['競走年月日'][4:6],r['競走年月日'][6:],r['競馬場'].strip(),int(r['レース番号']))
            try: P.setdefault(k,{})[int(r['単勝組番'])]=int(r['単勝払戻金（円）'].replace(',',''))
            except ValueError: pass
# 連系の払戻（馬単 u・三連複 t・三連単 x・馬連 q）
Q={}
def yen(s):
    try: return int(s.replace(',',''))
    except ValueError: return None
for f in fs:
    for r in rows(f,'payback'):
        if r['競馬場'].startswith('帯広'): continue
        k='%s-%s-%s|%s|%d'%(r['競走年月日'][:4],r['競走年月日'][4:6],r['競走年月日'][6:],r['競馬場'].strip(),int(r['レース番号']))
        for t,cs,m in (('u',['馬単組番1','馬単組番2'],'馬単払戻金（円）'),('t',[f'３連複組番馬番{j}' for j in (1,2,3)],'３連複払戻金（円）'),('x',[f'３連単組番馬番{j}' for j in (1,2,3)],'３連単払戻金（円）'),('q',['馬複組番1','馬複組番2'],'馬複払戻金（円）')):
            v=[yen(r[x]) for x in cs]; y=yen(r[m])
            if None in v or y is None: continue
            if t in 'tq': v.sort()
            Q.setdefault(k,{}).setdefault(t,{})['-'.join(map(str,v))]=y
json.dump(Q,open(os.path.join(os.path.dirname(os.path.abspath(out)),'paycombo.json'),'w'))
json.dump(P,open(os.path.join(os.path.dirname(os.path.abspath(out)),'payback.json'),'w'))

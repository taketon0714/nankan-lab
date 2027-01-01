# 開催中のオッズ（ばんえいを除く全場）を約2分おきに取り、live ブランチに競馬場ごとの <場コード>.json で置く（公式の上限は当日ファイルが2分に1回）
import csv,io,json,os,re,subprocess,sys,time,urllib.request,zipfile
from datetime import datetime,timedelta,timezone
JST=timezone(timedelta(hours=9)); now=lambda:datetime.now(JST)
B='https://www.keiba.go.jp/KeibaWeb/DataDownload/'; N={'大井':'ooi','船橋':'funabashi','川崎':'kawasaki','浦和':'urawa','門別':'monbetsu','盛岡':'morioka','水沢':'mizusawa','金沢':'kanazawa','笠松':'kasamatsu','名古屋':'nagoya','園田':'sonoda','姫路':'himeji','高知':'kochi','佐賀':'saga'}
T={'単勝':'s','複勝':'p','馬複':'q','ワイド':'w','馬単':'u','３連複':'t','３連単':'x'}
OUT=os.path.join(os.environ.get('RUNNER_TEMP','/tmp'),'live'); ONCE='once' in sys.argv; WAIT=125; H={}; C={}; POST={} # C=発走12分前からの三連複・三連単の記録（締め切り直前の動きの研究用）
# H=発走45分前からの単勝オッズの記録
def get(kind):
    with urllib.request.urlopen(B+kind+'DataDownload?type=daily',timeout=60) as r: return zipfile.ZipFile(io.BytesIO(r.read()))
def rows(z,name):
    for i in z.namelist():
        if name in i: yield from csv.DictReader(io.TextIOWrapper(z.open(i),'utf-8-sig',newline=''))
def key(r): d=r['競走年月日'].strip(); return f"{d[:4]}-{d[4:6]}-{d[6:]}|{r['競馬場'].strip()}|{int(r['レース番号'])}"
def odds():
    D={}
    for r in rows(get('Odds'),'odds'):
        if r['競馬場'].strip() not in N or r['賭式'] not in T: continue
        try: o=float(r['オッズ'])
        except ValueError: continue
        if o<1: continue
        t=T[r['賭式']]; v=[int(r[c]) for c in ('番号1','番号2','番号3') if r[c].strip()]
        if t in 'qwt': v.sort()
        D.setdefault(key(r),{}).setdefault(t,{})['-'.join(map(str,v))]=o
    return D
def results(z):
    # 終わったレースの着順・タイム・最初と最後のコーナーの通過順、いまの馬場状態、出走取消
    d=now().strftime('%Y%m%d'); X={}
    for r in rows(z,'racelist'):
        if r['競馬場'].strip() not in N or r['競走年月日'].strip()!=d: continue
        c=[r.get(f'コーナー通過順{j}') or '' for j in range(1,9)]; c=[[int(x) for x in re.findall(r'\d+',s)] for s in c if s]
        X[key(r)]={'g':r['馬場'].strip(),'w':r['天候'].strip(),'c':[c[0],c[-1]] if c else [],'f':{},'x':[]}
    for h in rows(z,'horselist'):
        if h['競馬場'].strip() not in N or key(h) not in X: continue
        t=h['タイム'].strip(); f=h['着順'].strip(); x=X[key(h)]
        if f.isdigit(): x['f'][int(h['馬番'])]=[int(f),int(t[:-3] or 0)*60+int(t[-3:])/10 if t.isdigit() else None]
        elif h['着差'].strip() in ('出走取消','競走除外'): x['x'].append(int(h['馬番']))
    return X
def snap(o):
    # 三連単の全目はかさばるので、1着ごと・三連複の目ごとの売れ方（割合）にまとめて残す
    x=o.get('x',{}); S=sum(1/v for v in x.values()) or 1; si={}; ti={}
    for k,v in x.items():
        a=k.split('-'); q='-'.join(sorted(a,key=int)); si[a[0]]=si.get(a[0],0)+1/v/S; ti[q]=ti.get(q,0)+1/v/S
    r=lambda d:{k:float(f'{v:.3g}') for k,v in d.items()}
    return {'t':{k:v for k,v in o.get('t',{}).items() if v<150},'x':{k:v for k,v in x.items() if v<80},'si':r(si),'ti':r(ti),'n':len(x),'X':round(S,4)}
def note(D):
    t=now()
    for k,p in POST.items():
        s=D.get(k,{}).get('s')
        if s and -3<=(p-t).total_seconds()/60<=45: H.setdefault(k,[]).append([t.strftime('%H:%M'),s])
        if s and -3<=(p-t).total_seconds()/60<=12:
            try: C.setdefault(k,[]).append([t.strftime('%H:%M'),snap(D[k])])
            except Exception as e: print('三連複の記録に失敗',type(e).__name__)
def resume():
    # 前の回が残した記録を引き継ぐ
    try:
        with urllib.request.urlopen(f"https://raw.githubusercontent.com/{os.environ['GITHUB_REPOSITORY']}/live/note.json",timeout=30) as r: j=json.load(r)
        if j['t'][:10]==now().strftime('%Y-%m-%d'): H.update(j.get('h') or {})
        with urllib.request.urlopen(f"https://raw.githubusercontent.com/{os.environ['GITHUB_REPOSITORY']}/live/note2.json",timeout=30) as r: j=json.load(r)
        if j['t'][:10]==now().strftime('%Y-%m-%d'): C.update(j.get('c') or {})
    except Exception as e: print('前の記録なし',type(e).__name__)
def push(D,X):
    os.makedirs(OUT,exist_ok=True); g=lambda *a:subprocess.run(['git','-C',OUT,*a],check=True,stdout=subprocess.DEVNULL)
    t=now().strftime('%Y-%m-%d %H:%M')
    def put(n,o):
        with open(os.path.join(OUT,n),'w') as f: json.dump(o,f,separators=(',',':'))
    put('note.json',{'t':t,'h':H}); put('note2.json',{'t':t,'c':C})
    for v,c in N.items():
        g_=lambda M:{k:x for k,x in M.items() if k.split('|')[1]==v}; r=g_(D)
        if r: put(c+'.json',{'t':t,'r':r,'d':g_(X),'h':g_(H)})
    if os.environ.get('GH_TOKEN') is None: return
    if not os.path.isdir(os.path.join(OUT,'.git')): g('init','-q','-b','live'); g('config','user.name','github-actions[bot]'); g('config','user.email','41898282+github-actions[bot]@users.noreply.github.com')
    g('add','-A'); has=subprocess.run(['git','-C',OUT,'rev-parse','-q','--verify','HEAD'],stdout=subprocess.DEVNULL).returncode==0
    g('commit','-q','-m','オッズ',*(['--amend'] if has else []),'--allow-empty')
    g('push','-q','-f',f"https://x-access-token:{os.environ['GH_TOKEN']}@github.com/{os.environ['GITHUB_REPOSITORY']}.git",'live')
def main():
    if ONCE: D=odds(); push(D,results(get('Race'))); print(now(),len(D),'レース'); return
    d=now().strftime('%Y%m%d'); P=[]
    z=get('Race'); X=results(z); last=time.time()
    for r in rows(z,'racelist'):
        if r['競馬場'].strip() in N and r['競走年月日'].strip()==d and r['発走時刻'].strip().isdigit():
            h=r['発走時刻'].strip().zfill(4); P.append(now().replace(hour=int(h[:2]),minute=int(h[2:]),second=0)); POST[key(r)]=P[-1]
    if not P: print('今日は開催なし'); return
    end=min(max(P)+timedelta(minutes=6),now()+timedelta(minutes=335)); first=min(P)-timedelta(minutes=60); print('発走',min(P),'〜',max(P),'終了予定',end)
    bad=0; resume()
    ran=now()<end
    while now()<end:
        if now()<first: time.sleep(min(600,max(5,(first-now()).total_seconds()))); continue
        t=time.time()
        try: D=odds(); note(D); push(D,X); bad=0; print(now().strftime('%H:%M:%S'),len(D),'レース',flush=True)
        except Exception as e:
            bad+=1; print(now().strftime('%H:%M:%S'),'失敗',type(e).__name__,flush=True)
            if bad>=8: raise SystemExit('続けて失敗したので終了')
        # 結果は急がないので、オッズを出したあとに取る（次の回で載る）
        try:
            if t-last>=125: last=time.time(); X=results(get('Race'))
        except Exception as e: print('結果の取得に失敗',type(e).__name__,flush=True)
        # 次は2分あけてから。発走の約4分前（締め切りの約2分前）にちょうど取れるよう、少し待つことがある
        s=max(125,WAIT*min(bad+1,4)-(time.time()-t)); q=[w for w in ((p-now()).total_seconds()-250 for p in P) if s<=w<=s+75]
        time.sleep(min(q) if q and not bad else s)
    if ran: open(os.path.join(os.environ.get('RUNNER_TEMP','/tmp'),'more' if end<max(P) else 'done'),'w').close() # more=まだレースが残っている、done=今日の分は終わり
main()

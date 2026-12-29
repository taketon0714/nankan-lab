# 開催中のオッズを約3分おきに取り、live ブランチの odds.json に置く（公式の上限は当日ファイルが2分に1回）
import csv,io,json,os,subprocess,sys,time,urllib.request,zipfile
from datetime import datetime,timedelta,timezone
JST=timezone(timedelta(hours=9)); now=lambda:datetime.now(JST)
B='https://www.keiba.go.jp/KeibaWeb/DataDownload/'; N={'大井','船橋','川崎','浦和'}
T={'単勝':'s','複勝':'p','馬複':'q','ワイド':'w','馬単':'u','３連複':'t','３連単':'x'}
OUT=os.path.join(os.environ.get('RUNNER_TEMP','/tmp'),'live'); ONCE='once' in sys.argv; WAIT=180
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
def push(D):
    os.makedirs(OUT,exist_ok=True); g=lambda *a:subprocess.run(['git','-C',OUT,*a],check=True,stdout=subprocess.DEVNULL)
    with open(os.path.join(OUT,'odds.json'),'w') as f: json.dump({'t':now().strftime('%Y-%m-%d %H:%M'),'r':D},f,separators=(',',':'))
    if os.environ.get('GH_TOKEN') is None: return
    if not os.path.isdir(os.path.join(OUT,'.git')): g('init','-q','-b','live'); g('config','user.name','github-actions[bot]'); g('config','user.email','41898282+github-actions[bot]@users.noreply.github.com')
    g('add','odds.json'); has=subprocess.run(['git','-C',OUT,'rev-parse','-q','--verify','HEAD'],stdout=subprocess.DEVNULL).returncode==0
    g('commit','-q','-m','オッズ',*(['--amend'] if has else []),'--allow-empty')
    g('push','-q','-f',f"https://x-access-token:{os.environ['GH_TOKEN']}@github.com/{os.environ['GITHUB_REPOSITORY']}.git",'live')
def main():
    if ONCE: D=odds(); push(D); print(now(),len(D),'レース'); return
    d=now().strftime('%Y%m%d'); P=[]
    for r in rows(get('Race'),'racelist'):
        if r['競馬場'].strip() in N and r['競走年月日'].strip()==d and r['発走時刻'].strip().isdigit():
            h=r['発走時刻'].strip().zfill(4); P.append(now().replace(hour=int(h[:2]),minute=int(h[2:]),second=0))
    if not P: print('今日は南関の開催なし'); return
    end=min(max(P)+timedelta(minutes=6),now()+timedelta(minutes=335)); first=min(P)-timedelta(minutes=60); print('発走',min(P),'〜',max(P),'終了予定',end)
    bad=0
    while now()<end:
        if now()<first: time.sleep(min(600,max(5,(first-now()).total_seconds()))); continue
        t=time.time()
        try: D=odds(); push(D); bad=0; print(now().strftime('%H:%M:%S'),len(D),'レース',flush=True)
        except Exception as e:
            bad+=1; print(now().strftime('%H:%M:%S'),'失敗',type(e).__name__,flush=True)
            if bad>=8: raise SystemExit('続けて失敗したので終了')
        time.sleep(max(125,WAIT*min(bad+1,4)-(time.time()-t)))
main()

# 過去の走りの新しい見方（ペース補正・上がり・距離別・人気より走ったか・着順レーティングなど29項目）。どれも前日までの結果だけから作る → nf.json {レース:{馬番:[29個]}}
import pandas as pd,numpy as np,json,collections as C,pickle,time
d=pd.read_csv('all.csv',usecols=['日付','競馬場','レース番号','距離','馬場状態','馬番','枠番','馬ID','騎手','着順','走破タイム','人気','通過率','上がり','調教師','賞金','四角率','レース上がり','増減'],low_memory=False)
for c in('着順','走破タイム','馬番','枠番','人気','通過率','上がり','賞金','四角率','レース上がり','増減','距離'):d[c]=pd.to_numeric(d[c],errors='coerce')
d['dt']=pd.to_datetime(d['日付'].astype(str),format='%Y%m%d');d['day']=(d.dt-pd.Timestamp('2023-01-01')).dt.days
d['k']=d.dt.dt.strftime('%Y-%m-%d')+'|'+d['競馬場']+'|'+d['レース番号'].astype(str)
d=d.sort_values(['day','競馬場','レース番号','馬番'],kind='stable').reset_index(drop=True)
# レースのペース：前半の平均速度と上がりの差を、同じ場・距離の過去平均と比べる（正=前が速い）
g=d.groupby('k',sort=False);r=g.first()[['day','競馬場','距離','レース上がり']].copy();r['win']=g['走破タイム'].min()
r['pf']=(r.win-r['レース上がり'])/(r['距離']-600).clip(lower=1)*200-r['レース上がり']/3
m=C.defaultdict(list);pz=[]
for k,v,x,p in zip(r.index,r['競馬場'],r['距離'],r.pf):
    a=m[(v,x)];pz.append(np.clip((np.mean(a[-200:])-p)/(np.std(a[-200:])+.05),-3,3) if len(a)>=20 and np.isfinite(p) else 0.)
    if np.isfinite(p):a.append(p)
PZ=dict(zip(r.index,pz))
HL=[45,120,300]
def dec(l,day,hl,j):  # l:[(day,値...)] 時間で薄めた和と重み
    s=w=0
    for x in l:
        if x[j] is None:continue
        q=.5**((day-x[0])/hl);s+=q*x[j];w+=q
    return s,w
H=C.defaultdict(list);ELO=C.defaultdict(float);JM=C.defaultdict(lambda:[0,0]);JT=C.defaultdict(lambda:[0,0]);TM=C.defaultdict(lambda:[0,0]);JH=C.defaultdict(lambda:[0,0]);FV=C.defaultdict(lambda:[0,0])
NM=['r45','r120','r300','rc6','rlog','l3f','pace','trip','dist','ven','elo','surp','surp1','trend','best5','sec5','sd','jmk','tmk','jtmk','jh','style','stylepace','cls','n','rest','front','gate']
CG=C.defaultdict(lambda:[0.,0.])  # コース（競馬場・距離）ごとの、内・中・外の枠の有利不利：人気よりどれだけ走ったか
out={};t0=time.time();# 人気ごとの「期待される着順の割合」
K=1.5
def rate(h,day,j,hl):
    s,w=dec(H[h],day,hl,j);return s/(w+K*.25) if w>0 else None
for day,D in d.groupby('day',sort=True):
    upd=[];cgu=[]
    for k,q in D.groupby('k',sort=False):
        ids=q['馬ID'].values;ven=q['競馬場'].iat[0];dist=q['距離'].iat[0];n=len(q);jk=q['騎手'].values;tr=q['調教師'].values;pr=q['賞金'].iat[0];F=[]
        for h,j,t,gt in zip(ids,jk,tr,q['馬番'].values):
            L=H[h];f=[None]*len(NM)
            if L:
                for a,hl in enumerate(HL):f[a]=rate(h,day,1,hl)
                f[3]=rate(h,day,2,120);f[4]=rate(h,day,3,120);f[5]=rate(h,day,4,120);f[6]=rate(h,day,5,120)
                f[7]=rate(h,day,6,120)
                b=[x for x in L if x[1] is not None];mu=np.mean([x[1] for x in b]) if b else 0
                s=[x[1]-mu for x in b if abs(x[7]-dist)<=150];f[8]=sum(s)/(len(s)+4)
                s=[x[1]-mu for x in b if x[8]==ven];f[9]=sum(s)/(len(s)+4)
                f[11]=rate(h,day,9,180);f[12]=L[-1][9]
                v=[x[1] for x in b[-6:]]
                if len(v)>=4:f[13]=np.mean(v[-2:])-np.mean(v[:-2])
                if v:w5=sorted(v[-5:],reverse=True);f[14]=w5[0];f[15]=w5[min(1,len(w5)-1)];f[16]=np.std(v[-5:]) if len(v)>2 else None
                s=[x[10] for x in L[-5:] if x[10] is not None];f[21]=np.mean(s) if s else None
                s=[x[11] for x in L[-3:] if x[11]];f[23]=np.log(np.mean(s)/pr) if s and pr>0 else None
                f[24]=np.log1p(len(L));f[25]=np.log1p(min(day-L[-1][0],180));f[26]=np.mean([x[10]<.2 for x in L[-5:] if x[10] is not None] or [0])
            else:f[24]=0
            f[10]=ELO[h];f[17]=JM[j][0]/(JM[j][1]+60);f[18]=TM[t][0]/(TM[t][1]+60);f[19]=JT[(j,t)][0]/(JT[(j,t)][1]+30);f[20]=JH[(j,h)][0]/(JH[(j,h)][1]+4);f[27]=gt/n
            F.append(f)
        X=np.array(F,float);st=X[:,21];nf=np.nansum(st<.25);X[:,22]=(st-.5)*(nf-2.5) if np.isfinite(st).any() else np.nan
        with np.errstate(all='ignore'):
            mu=np.nanmean(X,0) if len(X) else 0;mu=np.where(np.isfinite(mu),mu,0);miss=np.isnan(X);X=np.where(miss,mu,X)
        cg=np.array([(lambda a:a[0]/(a[1]+150))(CG[ven,dist,min(2,int(3*i/n))]) for i in range(n)])
        pf=q['着順'].values;pq=q['人気'].values;kk=(pf>0)&np.isfinite(pq);mm=kk.sum()
        if mm>=5:cgu+=[((ven,dist,min(2,int(3*i/n))),(min(pq[i],mm)-pf[i])/(mm-1)) for i in range(n) if kk[i]]
        out[k]=(q['馬番'].values.astype(int),np.c_[X-mu,cg-cg.mean()].astype('f4'),X[:,24]==0,q['人気'].values)
        ok=(q['着順'].values>0)&(q['走破タイム'].values>0)
        if ok.sum()<5:continue
        Q=q[ok];y=-(Q['走破タイム'].values-Q['走破タイム'].min())*1600/dist;ih=Q['馬ID'].values;ps=Q['通過率'].fillna(.5).values;z=PZ[k]
        p0=np.array([rate(h,day,1,120) if H[h] else np.nan for h in ih],float);kn=np.isfinite(p0)
        def adj(v,p0=p0,kn=kn):  # 相手の強さで補正（過去に走った馬がどれだけ強いか）
            c=np.mean(v[kn]-p0[kn]) if kn.sum()>=3 else v.mean()+.0;return v-c
        y3=adj(np.maximum(y,-3));y6=adj(np.maximum(y,-6));yl=-np.log1p(-y);yl=yl-yl.mean()+(p0[kn].mean() if kn.sum()>=3 else 0)*.35
        l3=Q['上がり'].values;l3=np.clip(np.nanmean(l3)-l3,-3,3) if np.isfinite(l3).sum()>3 else np.full(len(Q),np.nan)
        # ペース補正：速い流れを前で走った、遅い流れを後ろから来た → 上乗せ
        pc=y3+.12*z*(.5-ps)*2
        fin=Q['着順'].values;c4=Q['四角率'].fillna(.5).values;fr=(fin-1)/(len(Q)-1);trip=c4-fr   # 4角からどれだけ順位を上げたか
        pp=Q['人気'].values;su=np.where(np.isfinite(pp),(np.minimum(pp,len(Q))-fin)/(len(Q)-1),np.nan)
        e=np.array([ELO[h] for h in ih]);pe=1/(1+np.exp(-(e[:,None]-e[None,:])));sc=(fin[None,:]>fin[:,None])*1.;np.fill_diagonal(pe,0);de=(sc-pe).sum(1)/(len(Q)-1)
        for i,h in enumerate(ih):
            nz=lambda v:float(v) if np.isfinite(v) else None
            upd.append((h,(day,y3[i],y6[i],yl[i],nz(l3[i]),pc[i],trip[i],dist,ven,nz(su[i]),nz(Q['通過率'].values[i]),pr),de[i],Q['騎手'].values[i],Q['調教師'].values[i],nz(su[i])))
    for c_,s in cgu:a=CG[c_];a[0]=a[0]*.998+s;a[1]=a[1]*.998+1
    for h,x,de,j,t,s in upd:
        H[h].append(x);H[h]=H[h][-20:];ELO[h]+=.9*de
        if s is not None:
            for M,key in((JM,j),(TM,t),(JT,(j,t)),(JH,(j,h))):M[key][0]+=s;M[key][1]+=1
            for M,key in((JM,j),(TM,t)):M[key][0]*=.9985;M[key][1]*=.9985
now=(pd.Timestamp.now('UTC')+pd.Timedelta(hours=9)).strftime('%Y-%m-%d')
json.dump({k:{str(n):[round(float(v),5) for v in x] for n,x in zip(o[0],o[1])} for k,o in out.items() if k[:10]>=now},open('nf.json','w'),separators=(',',':'));print('nf',len(out),round(time.time()-t0),'秒')

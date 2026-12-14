# /// script
# dependencies = ["numpy"]
# ///
import subprocess, sys, json
import numpy as np
from pathlib import Path

D = Path(sys.argv[1])
SR = 44100

def load(p):
    raw = subprocess.run(["ffmpeg","-v","error","-i",str(p),"-f","f32le","-ac","2","-ar",str(SR),"-"],capture_output=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).reshape(-1,2)
    return a

def db(x): return 20*np.log10(max(x,1e-9))

rows=[]
for p in sorted(D.glob("*.mp3")):
    a = load(p); L,R = a[:,0], a[:,1]; m = (L+R)/2
    dur = len(m)/SR
    rms = np.sqrt(np.mean(m**2)); peak = np.max(np.abs(a))
    # spectrum
    n=len(m); spec=np.abs(np.fft.rfft(m*np.hanning(n))); f=np.fft.rfftfreq(n,1/SR)
    pw=spec**2; tot=pw.sum()+1e-12
    cent=(f*pw).sum()/tot
    cum=np.cumsum(pw)/tot
    roll85=f[np.searchsorted(cum,0.85)]
    bands={}
    for name,lo,hi in [("sub<60",0,60),("low60-250",60,250),("mid250-2k",250,2000),("hm2-6k",2000,6000),("hi>6k",6000,22050)]:
        bands[name]=round(100*pw[(f>=lo)&(f<hi)].sum()/tot,1)
    flat=np.exp(np.mean(np.log(pw[1:]+1e-20)))/np.mean(pw[1:]+1e-20)
    # top peaks
    idx=np.argsort(spec[(f>20)])[::-1]; ff=f[f>20]
    peaks=[]
    for i in idx:
        if all(abs(ff[i]-q)>8 for q in peaks): peaks.append(round(float(ff[i]),1))
        if len(peaks)==4: break
    # per-channel peak freq (binaural check)
    def pk(x):
        s=np.abs(np.fft.rfft(x*np.hanning(n))); sel=(f>40)&(f<1000); return float(f[sel][np.argmax(s[sel])])
    lp,rp=pk(L),pk(R)
    corr=float(np.corrcoef(L,R)[0,1]) if np.std(L)>0 and np.std(R)>0 else 1.0
    # envelope / rhythm
    hop=int(SR*0.01); env=np.sqrt(np.convolve(m**2,np.ones(hop)/hop,'same'))[::hop]
    envdb=20*np.log10(env+1e-6)
    dyn=float(np.percentile(envdb,95)-np.percentile(envdb,10))
    e=env-env.mean(); ac=np.correlate(e,e,'full')[len(e)-1:]; ac/=ac[0]+1e-12
    lag_lo,lag_hi=20,min(len(ac)-1,300)  # 0.2..3 s
    lag=lag_lo+int(np.argmax(ac[lag_lo:lag_hi])); per=lag*0.01; acv=float(ac[lag])
    silence=float(np.mean(envdb<-60)*100)
    # loop seam: compare rms last 50ms vs first 50ms and sample jump
    k=int(SR*0.05); seam=db(np.sqrt(np.mean(m[-k:]**2)))-db(np.sqrt(np.mean(m[:k]**2)))
    jump=float(np.max(np.abs(a[-1]-a[0])))
    rows.append(dict(id=p.stem,dur=round(dur,2),rms=round(db(rms),1),peak=round(db(peak),1),cent=int(cent),roll85=int(roll85),
        flat=round(float(flat),3),bands=bands,peaks=peaks,LRpk=(round(lp,1),round(rp,1)),corr=round(corr,3),
        dyn=round(dyn,1),period=round(per,2),acv=round(acv,2),silence=round(silence,1),seam_db=round(seam,1),jump=round(jump,3)))
for r in rows: print(json.dumps(r, default=float))

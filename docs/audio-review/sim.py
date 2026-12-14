# /// script
# dependencies = ["numpy"]
# ///
import subprocess, sys, numpy as np
from pathlib import Path
D=Path(sys.argv[1]); SR=44100
edges=[20*2**(i/3) for i in range(31)]
V={}
for p in sorted(D.glob("*.mp3")):
    raw=subprocess.run(["ffmpeg","-v","error","-i",str(p),"-f","f32le","-ac","1","-ar",str(SR),"-"],capture_output=True).stdout
    m=np.frombuffer(raw,np.float32); n=len(m)
    pw=np.abs(np.fft.rfft(m*np.hanning(n)))**2; f=np.fft.rfftfreq(n,1/SR)
    v=np.array([pw[(f>=a)&(f<b)].sum() for a,b in zip(edges[:-1],edges[1:])])+1e-12
    v=10*np.log10(v/v.sum()); V[p.stem]=v-v.mean()
    # slope dB/oct via regression over 60Hz-12kHz
    c=np.array([(a*b)**.5 for a,b in zip(edges[:-1],edges[1:])]); bw=np.array([b-a for a,b in zip(edges[:-1],edges[1:])])
    dens=10*np.log10((v and 1) and (10**(v/10))/bw) if False else None
    lu=subprocess.run(["ffmpeg","-v","info","-nostats","-i",str(p),"-af","ebur128","-f","null","-"],capture_output=True,text=True).stderr
    I=[l for l in lu.splitlines() if l.strip().startswith("I:")][-1].split()[1]
    TP=None
    print(f"{p.stem:<12} LUFS={I}")
ks=list(V); M=np.array([V[k] for k in ks]); M=M/np.linalg.norm(M,axis=1,keepdims=True); S=M@M.T
print()
for i,k in enumerate(ks):
    o=np.argsort(S[i])[::-1][1:3]
    print(f"{k:<12} mirip -> " + ", ".join(f"{ks[j]}({S[i,j]:.2f})" for j in o))

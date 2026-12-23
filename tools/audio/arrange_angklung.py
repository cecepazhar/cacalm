#!/usr/bin/env python3
"""Arrange "Cing Cangkeling" for angklung from one ElevenLabs sound effect.

  python tools/audio/arrange_angklung.py && python tools/audio/process.py --only r-angklung

Costs no credits. The AI music model did not produce an angklung sound, so the bamboo
strikes are cut from raw/angklung-shake.mp3 (sound-generation, eleven_text_to_sound_v3,
5 s, prompt_influence 0.7: "A single Indonesian angklung ... shaken continuously by hand")
and re-triggered about ten times a second at each note of the score.

Melody: traditional, West Java, composer unknown. Notation compared between
sekitarmusik.com and notlaguku.blogspot.com. The B phrase is original to CACalm.
"""
import subprocess
from pathlib import Path

import numpy as np

RAW=Path(__file__).resolve().parents[2]/'audio-src'/'ai-v2'/'raw'
R=48000;rng=np.random.default_rng(7)
src=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',str(RAW/'angklung-shake.mp3'),'-ac','1','-ar',str(R),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).astype(float)
def bandclean(x):                       # drop rumble below the tube's own note
    X=np.fft.rfft(x);f=np.fft.rfftfreq(len(x),1/R);return np.fft.irfft(X/(1+(500/np.maximum(f,1))**6),len(x))
src=bandclean(src)
G=[]
for t,f0,d in [(.600,994,.23),(1.145,995.5,.12),(1.264,936,.19),(2.383,934,.24),(3.190,935,.27)]:
    g=src[int(t*R):int((t+d)*R)].copy();n=len(g);g[:96]*=np.linspace(0,1,96);k=int(n*.6);g[-k:]*=np.cos(np.linspace(0,np.pi/2,k))**2
    # refine the pitch, so every tube is in tune
    m=abs(np.fft.rfft(g*np.hanning(n),1<<19));q=np.fft.rfftfreq(1<<19,1/R);b=(q>f0-25)&(q<f0+25);f0=q[b][np.argmax(m[b])]
    G.append((g/np.sqrt((g**2).sum())*12,f0))
cache={}
def strike(i,f):
    if (i,round(f,2)) not in cache:
        g,f0=G[i];s=f/f0;cache[i,round(f,2)]=np.interp(np.arange(0,len(g)-1,s),np.arange(len(g)),g)*np.sqrt(s)
    return cache[i,round(f,2)]
DO=466.16;ST={'1':0,'2':2,'3':4,'5':7,'6':9}
def hz(n):                              # 5, = octave below, 1' = octave above
    return DO*2**((ST[n[0]]+12*(n.count("'")-n.count(",")))/12)
N=7290000;BEATS=32;Q=N/R/(6*BEATS)   # about 76 BPM; N factors well, so the FFTs are quick
A="5 1|6 .5|1' .5|1' .5|1' .5|2' .5|1' .5|5 .5|5 .5|6 .5|1' .5|1' 2|5 .5|5 .5|6 .5|3 .5|3 .5|3 .5|2 .5|3 .5|5 .5|5 .5|3 .5|2 .5|1 2|"\
  "5 1|6 .5|1' .5|1' .5|1' .5|2' .5|1' .5|5 1|6 .5|1' .5|1' 2|5 1|6 .5|3 .5|3 .5|3 .5|2 .5|3 .5|5 1|3 .5|2 .5|1 2"
# original pentatonic answer phrase, for contrast
B="3 2|5 1|6 1|5 3|0 1|2 2|3 1|5 1|3 3|0 1|6 2|1' 1|6 1|5 3|0 1|3 1|2 1|1 1|2 1|1 3|0 1"
parse=lambda s:[(a.split()[0],float(a.split()[1])) for a in s.split('|')]
A,B=parse(A),parse(B);assert sum(d for _,d in A)==BEATS and sum(d for _,d in B)==BEATS
S=[]                                     # (beat, dur, note, gain, pan)
def line(sec,mel,g,pan,shift='',third=0):
    t=sec*BEATS
    for n,d in mel:
        if n!='0':
            S.append((t,d,n+shift,g,pan))
            if third and d>=1:
                o=['1','2','3','5','6'];i=o.index(n[0]);S.append((t,d,(o[i-2]+n[1:]+(',' if i<2 else '')).replace("',",""),g*.5,-pan))
        t+=d
BASS_A=["1,","1,","5,","1,","1,","1,","5,","1,","1,","1,","5,","1,","1,","1,","5,","1,"]
BASS_B=["1,","6,","5,","5,","5,","6,","5,","5,","6,","6,","5,","5,","1,","5,","1,","1,"]
def bass(sec,b,g):
    for k,n in enumerate(b):
        n={'1,':'1'}.get(n,n);S.append((sec*BEATS+2*k,1.6,n,g,.35))
line(0,A,.8,-.1)
line(1,A,.85,-.15,third=1);bass(1,BASS_A,.3)
line(2,B,.75,.15);bass(2,BASS_B,.28)
line(3,A,.9,-.1,third=1);bass(3,BASS_A,.34)
line(4,B,.7,.15,third=1);bass(4,BASS_B,.26)
line(5,A,.68,-.1);bass(5,BASS_A,.2)
out=np.zeros((N,2))
def add(t,y,g,pan):
    i=(int(t*R)+np.arange(len(y)))%N;a=(pan+1)*np.pi/4;out[i,0]+=y*g*np.cos(a);out[i,1]+=y*g*np.sin(a)  # wraps: seamless loop
for b,d,n,g,pan in S:
    t0=b*Q+rng.normal(0,.006);L=d*Q*.96;f=hz(n);t=0;k=0
    while t<L-.035:
        env=(1.0 if k==0 else .62+.2*np.sin(np.pi*min(1,t/L)))*(1 if L-t>.12 else .7)
        a=g*env*(1 if k%2==0 else .9)*rng.uniform(.82,1.1)
        add(t0+t,strike(rng.integers(len(G)),f),a,pan)
        add(t0+t+rng.uniform(.004,.016),strike(rng.integers(len(G)),2*f),a*(.3 if f>500 else .16),pan)   # second tube, octave higher
        t+=rng.normal(.092,.007);k+=1
n=int(.9*R);h=rng.normal(size=(n,2))*np.exp(-np.arange(n)/(.17*R))[:,None];h[:int(.012*R)]=0
X=np.fft.rfft(out,axis=0);f=np.fft.rfftfreq(N,1/R);H=np.fft.rfft(h,N,axis=0)/np.sqrt((h**2).sum(0))/(1+(f/4500)**2)[:,None]
out=out+.22*np.fft.irfft(X*H,N,axis=0)
X=np.fft.rfft(out,axis=0)/np.sqrt(1+(f/6500)**4)[:,None];out=np.fft.irfft(X,N,axis=0)
out/=abs(out).max()/.8
# process.py crossfades the first second into the last. Leading with a copy of the final
# second makes that a crossfade of identical audio, so the bar line and the beat survive.
out=np.concatenate([out[-R:],out]).astype(np.float32)
subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(R),'-ac','2','-i','-','-b:a','192k',str(RAW/'r-angklung.mp3')],input=out.tobytes(),check=True)
print(f'ok r-angklung.mp3: {N/R:.1f} s loop, {len(S)} notes')

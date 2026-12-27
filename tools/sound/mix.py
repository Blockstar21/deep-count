# rebuilds what a phone would play from a test game's log, so the balance can be measured and looked at
import json,sys,numpy as np
from ump import load,SR
from scipy.signal import butter,sosfilt,resample
L=json.load(open(sys.argv[1])); t0=float(sys.argv[3]) if len(sys.argv)>3 else L[0][0]; dur=float(sys.argv[4]) if len(sys.argv)>4 else L[-1][0]-t0+4
D='/home/claude/work/game/assets/snd/'; B={}
def get(n):
    if n not in B: x=load(D+n+'.mp3'); B[n]=x[max(0,int(np.argmax(np.abs(x)>.03*np.abs(x[:SR]).max()))-88):]
    return B[n]
N=int(dur*SR); out=np.zeros(N); lay={}
def bed(n,sec): x=load(D+n+'.mp3'); x=x[1200:1200+int(sec*SR)]; return np.tile(x,N//len(x)+1)[:N]
lv=np.zeros((2,N)); cr,tn=.055,0
ev=[e for e in L if e[1]=='level']; k=0; c=[.0,.0]; step=441
for i in range(0,N,step):
    t=t0+i/SR
    while k<len(ev) and ev[k][0]<=t: cr,tn=ev[k][2],ev[k][3]; k+=1
    c[0]+=(cr/.06-c[0])*.0125; c[1]+=((.04+.26*tn)-c[1])*.0071; lv[:,i:i+step]=np.array(c)[:,None]
B1=bed('bed1',11)*.34*lv[0]+bed('bed2',23)*.16*lv[0]+bed('live',19)*lv[1]; out+=B1
for e in L:
    if e[1]=='level' or not(t0<=e[0]<t0+dur): continue
    _,n,g,r,at,pan,far=e; x=get(n); x=resample(x,int(len(x)/r)) if abs(r-1)>.002 else x
    if far>.05: x=sosfilt(butter(1,9000*.16**far,'low',fs=SR,output='sos'),x)
    i=int((e[0]-t0+at)*SR); m=min(len(x),N-i); out[i:i+m]+=g*x[:m]; lay.setdefault(n,[]).append(20*np.log10(np.abs(g*x).max()+1e-9))
out*=.85; print('bed rms dB',round(20*np.log10(B1.std()*.85),1),'peak',round(np.abs(out).max(),2),'over 1.0:',(np.abs(out)>1).mean())
print({n:round(np.mean(v),1) for n,v in sorted(lay.items())})
import soundfile as sf; sf.write(sys.argv[2],np.tanh(out),SR)

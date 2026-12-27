# turns a spoken word into a yell, then sits it next to the real recorded call
import numpy as np, pyworld as pw, soundfile as sf, sys, os
from scipy.signal import butter,sosfilt,resample_poly,firwin2,fftconvolve
from ump import load,real,real1,SR
rng=np.random.default_rng(5)
def trim(x,f=.02):
    e=np.convolve(np.abs(x),np.ones(400)/400,'same'); on=np.flatnonzero(e>f*e.max()); return x[max(0,on[0]-300):on[-1]+900]
def yell(x,sr,peak,hold,end=.5,rasp=.5):
    x=x.astype(np.float64); f0,t=pw.harvest(x,sr,f0_floor=60,f0_ceil=400,frame_period=5); f0=pw.stonemask(x,f0,t,sr); sp=pw.cheaptrick(x,f0,t,sr); ap=pw.d4c(x,f0,t,sr)
    v=f0>0; e=np.sqrt(sp.sum(1)); ed=np.flatnonzero(np.diff(np.r_[0,v.astype(int),0])); runs=[(a,b) for a,b in zip(ed[::2],ed[1::2]) if b-a>6]; L=max(runs,key=lambda r:r[1]-r[0])
    slow=np.ones(len(f0))
    a,b=L; n=b-a; w=np.clip(np.minimum((np.arange(n)-n*.25)/(n*.2),(n*.8-np.arange(n))/(n*.15)),0,1); slow[a:b]+=w*hold
    clk=np.cumsum(slow); N=int(clk[-1]); src=np.interp(np.arange(N),clk,np.arange(len(f0))); i=np.clip(src.astype(int),0,len(f0)-2); w=(src-i)[:,None]
    sp=np.exp(np.log(sp[i])*(1-w)+np.log(sp[i+1])*w); ap=ap[i]*(1-w)+ap[i+1]*w; vv=v[np.clip(np.round(src).astype(int),0,len(v)-1)]
    # a yell jumps up fast and then falls the whole way down
    nf=np.zeros(N); ed=np.flatnonzero(np.diff(np.r_[0,vv.astype(int),0])); rs=list(zip(ed[::2],ed[1::2])); big=max(rs,key=lambda r:r[1]-r[0])
    for a,b in rs:
        u=np.linspace(0,1,b-a); pk=peak if (a,b)==big else peak*.82
        nf[a:b]=pk*np.interp(u,[0,.14,.32,1],[.72,1,.96,end])
    j=np.convolve(rng.normal(0,1,N),np.ones(3)/3,'same'); nf*=1+.018*j*vv
    hz=np.linspace(0,sr/2,sp.shape[1]); warp=hz/(1.05+.16*np.exp(-((hz-650)/420)**2)); sp=np.stack([np.exp(np.interp(warp,hz,np.log(s))) for s in sp])
    ap=np.clip(ap+rasp*.35*np.clip((hz-900)/3000,0,1)[None,:]*vv[:,None],0,1)
    y=pw.synthesize(nf,sp,ap,sr,5)
    # gravel: the folds skip, so every other cycle is weaker
    ph=np.cumsum(np.interp(np.arange(len(y))/sr*200,np.arange(N),nf))/sr; g=1-rasp*.30*(.5+.5*np.cos(np.pi*ph)); y=y[:len(ph)]*g[:len(y)]
    return resample_poly(y,SR,sr)
def ltas(x,n=2048):
    w=np.hanning(n); F=[np.abs(np.fft.rfft(x[i:i+n]*w))**2 for i in range(0,len(x)-n,n//2)]; F=np.array(F); p=F.sum(1); return np.sqrt(F[p>.1*p.max()].mean(0))
def smooth(m,hz,oct=.5):
    o=np.zeros_like(m)
    for i,h in enumerate(hz):
        lo,hi=max(h*2**-oct,20),max(h*2**oct,60); q=(hz>=lo)&(hz<=hi); o[i]=m[q].mean()
    return o
def match(x,ref,amt=.8):
    n=2048; hz=np.fft.rfftfreq(n,1/SR); a=smooth(ltas(x),hz); b=smooth(ltas(ref),hz); g=np.clip((b/b.max()+1e-4)/(a/a.max()+1e-4),.12,8)**amt; g[hz<110]*=.1; g[hz>9000]*=np.linspace(1,.3,(hz>9000).sum()); h=firwin2(1023,hz/(SR/2),g/g.max()); return fftconvolve(x,h,'same')
def squash(x,k=.5,drive=1.8):
    e=np.sqrt(np.convolve(x*x,np.ones(700)/700,'same'))+1e-6; e=np.maximum(e,.05*e.max()); x=x*(e/e.max())**-k; x/=np.abs(x).max(); return np.tanh(drive*x)/np.tanh(drive)
if __name__=='__main__':
    from asr import hear
    os.makedirs('ump',exist_ok=True)
    for v in ('fenrir','onyx','michael','adam','echo'):
        for w,pk,h in (('strike',300,1.2),('strike',250,1.8)):
            x,sr=sf.read(f'raw/{v}_{w}.wav'); y=squash(match(yell(trim(x),sr,pk,h),real)); n=f'ump/{v}_{w}_{pk}'; sf.write(n+'.wav',y*.8,SR)
            print(n,round(len(y)/SR,2),'=>',hear(None,x=resample_poly(y,160,441).astype(np.float32)))

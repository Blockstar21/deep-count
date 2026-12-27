import sys,subprocess,numpy as np
from scipy.signal import spectrogram
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
def load(f,sr=44100):
    r=subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(r,np.float32)
fs=sys.argv[2:]; fig,ax=plt.subplots(len(fs)*2,1,figsize=(15,4.2*len(fs)))
for i,f in enumerate(fs):
    x=load(f); t=np.arange(len(x))/44100
    n=441; e=np.sqrt(np.convolve(x**2,np.ones(n)/n,'same')); a=ax[i*2]; a.plot(t,20*np.log10(e+1e-5),lw=.8); a.set_xlim(0,t[-1]); a.set_ylim(-70,0); a.set_title(f.split('/')[-1]); a.grid(); a.set_xticks(np.arange(0,t[-1],t[-1]/25).round(2))
    F,TT,S=spectrogram(x,44100,nperseg=1024,noverlap=768); a=ax[i*2+1]; a.pcolormesh(TT,F,10*np.log10(S+1e-10),vmin=-90,vmax=-35,cmap='magma'); a.set_ylim(0,8000); a.set_xlim(0,t[-1])
plt.tight_layout(); plt.savefig(sys.argv[1],dpi=62)

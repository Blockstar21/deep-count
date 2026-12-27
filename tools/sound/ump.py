import numpy as np, pyworld as pw, sherpa_onnx, subprocess, soundfile as sf, glob, sys
from scipy.signal import butter, sosfilt, resample_poly, firwin2, fftconvolve
SR=44100
def load(f,sr=SR):
    return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True).stdout,np.float32).astype(float)
A='/home/claude/brandon2196-oss/spelling-slugger/audio-src/sfx/'
real=load(A+'ump-strike3/ump-strike3-2.flac'); real1=load(A+'ump-strike3/ump-strike3-1.flac')
def f0of(x,sr=SR,hi=600):
    f,t=pw.harvest(x,sr,f0_floor=70,f0_ceil=hi); return f,t
if __name__=='__main__':
    for n,x in (('you are out',real),('strike three',real1)):
        f,t=f0of(x); print(n,[int(v) for v in f[::12]])

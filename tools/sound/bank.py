# builds assets/snd/*.mp3 from free recordings (see licenses/SOUNDS.md). Every step here is trimming, leveling, filtering and room sound.
import numpy as np, subprocess, os, sys, json, soundfile as sf
from scipy.signal import butter,sosfilt,resample_poly,fftconvolve,resample
from shout import yell,trim,match,squash
SR=44100; rng=np.random.default_rng(11)
SS='/home/claude/brandon2196-oss/spelling-slugger/audio-src/'; A=SS+'sfx/'; L='/home/claude/lithodora/smallball-tools/club-kit/extension/sfx/'; G='/home/claude/joepio/godot-crowd-sound/addons/crowd_sound/samples/'
OUT='out'; os.makedirs(OUT,exist_ok=True)
for f in os.listdir(OUT): os.remove(OUT+'/'+f)
def load(f,ch=1): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac',str(ch),'-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout,np.float32).astype(float).reshape(-1,ch)
def F(x,kind,f,n=2): return sosfilt(butter(n,f,kind,fs=SR,output='sos'),x,axis=0)
def onset(x,k=.25): e=np.abs(x).max(1) if x.ndim>1 else np.abs(x); return int(np.argmax(e>k*e.max()))
def fade(x,i=.002,o=.05):
    x=x.copy(); a,b=int(i*SR),int(o*SR)
    if a: x[:a]*=np.linspace(0,1,a)[:,None] if x.ndim>1 else np.linspace(0,1,a)
    if b: w=np.cos(np.linspace(0,np.pi/2,b))**2; x[-b:]*=w[:,None] if x.ndim>1 else w
    return x
def rate(x,r): return resample(x,int(len(x)/r))
IR=load(SS+'ir/stadium.flac')[:,0]; IR=IR[onset(IR,.5):]; IR[:int(.004*SR)]=0; IR/=np.sqrt((IR**2).sum())
def park(x,wet,slap=0,tail=1.2):
    y=np.zeros(len(x)+int(tail*SR)); y[:len(x)]=x; w=fftconvolve(F(F(x,'high',250),'low',4200),IR)[:len(y)]; y[:len(w)]+=wet*w
    if slap: # the far stands answer
        for d,g in ((.17,.7),(.31,.45),(.46,.25)): s=F(x,'low',1900)*g*slap; i=int(d*SR); n=min(len(s),len(y)-i); y[i:i+n]+=s[:n]
    return fade(y,0,tail*.6)
def save(n,x,br=96,peak=None,rms=None,sr=SR):
    x=np.asarray(x); x=x if x.ndim>1 else x[:,None]
    if rms: # loudness of the loud part
        e=np.sort((x**2).mean(1)); x=x*10**(rms/20)/np.sqrt(e[-len(e)//3:].mean())
        m=np.abs(x).max(); x=np.tanh(x*1.0)/1.0 if m>.95 else x
    if peak: x=x*peak/np.abs(x).max()
    p=subprocess.Popen(['ffmpeg','-v','error','-y','-f','f32le','-ac',str(x.shape[1]),'-ar',str(SR),'-i','-','-map_metadata','-1','-ar',str(sr),'-c:a','libmp3lame','-b:a',f'{br}k',f'{OUT}/{n}.mp3'],stdin=subprocess.PIPE); p.communicate(x.astype(np.float32).tobytes())
def hit(f,ln=.12,hp=90,pre=.0015): x=load(f)[:,0]; x=F(x,'high',hp,3); i=max(0,onset(x)-int(pre*SR)); return fade(x[i:i+int(ln*SR)],.0005,.05)
def add(*q): n=max(len(x) for x in q); y=np.zeros(n); [y.__setitem__(slice(0,len(x)),y[:len(x)]+x) for x in q]; return y
N=lambda x:x/np.abs(x).max()
# ---- the bat: real wood on a real ball, and the park answering
for i in range(4): x=N(hit(A+f'crack/crack-{i+1}.flac')); save(f'bat{i+1}',park(x,.30,.05),peak=.9)
for i in range(3): x=N(hit(A+f'crack-hr/crack-hr-{i+1}.flac',.16)); b=N(rate(hit(A+f'crack/crack-{[4,1,3][i]}.flac'),.82)); y=N(np.tanh(1.7*add(x,.55*b,.35*N(F(b,'low',420))))); save(f'big{i+1}',park(y,.42,.10,1.6),peak=.97)
for i,(k,r) in enumerate(((2,1.35),(4,1.2))): x=N(F(rate(hit(A+f'crack/crack-{k}.flac',.06),r),'high',1300)); save(f'tip{i+1}',park(x,.12,0,.4),peak=.7)
# ---- leather
for i in range(4): x=N(hit(A+f'mitt/mitt-{i+1}.flac',.14,70)); y=N(np.tanh(1.5*add(x,.4*N(F(rate(x,.8),'low',500))))); save(f'mitt{i+1}',park(y,.22,.03,.7),peak=.9)
for i in range(3): x=N(hit(A+f'mitt/mitt-{[1,2,3][i]}.flac',.14,120)); save(f'glove{i+1}',park(x,.18,0,.5),peak=.8)
# ---- air, ground and wall
for i in range(3): x=load(A+f'whiff/whiff-{i+1}.flac')[:,0]; x=F(x,'high',140); c=int(np.argmax(np.convolve(x**2,np.ones(900),'same'))); x=x[max(0,c-int(.13*SR)):c+int(.17*SR)]; save(f'swish{i+1}',fade(x,.02,.08),peak=.7)
for i in range(2): x=load(A+f'ball-wall/ball-wall-{i+1}.flac')[:,0]; x=F(x,'high',60); x=x[max(0,onset(x)-60):]; save(f'wall{i+1}',park(fade(x[:int(.6*SR)],.0005,.2),.25,.05,.8),peak=.9)
for i,(k,r) in enumerate(((2,.55),(4,.62))): x=N(F(rate(hit(A+f'mitt/mitt-{k}.flac',.1,60),r),'low',620)); n=rng.normal(0,1,int(.09*SR)); n=F(F(n,'high',900),'low',4200)*np.exp(-np.arange(len(n))/SR*55); save(f'turf{i+1}',fade(add(x,.10*N(n)),.0005,.05),peak=.8)
def scrape(d,seed): # dirt under a slide: thousands of grains, thick at first, thinning out
    r=np.random.default_rng(seed); n=int(d*SR); t=np.arange(n)/SR; env=np.minimum(1,t/.03)*np.exp(-t*3.1/d); g=np.zeros(n); k=r.random(n)<.035*env; g[k]=r.normal(0,1,k.sum())*r.random(k.sum())**2; a=F(F(g,'high',380),'low',5200); b=F(F(r.normal(0,1,n),'high',180),'low',900)*env*.13*(1+.5*np.convolve(r.normal(0,1,n),np.ones(1500)/40,'same')); lo=F(r.normal(0,1,n),'low',160)*np.exp(-t*16)*2.0; return N(a)*.8+N(b)*.6+N(lo)*.5
for i in range(2): save(f'dirt{i+1}',park(fade(scrape(.62+.1*i,20+i),.004,.12),.10,0,.3),peak=.7)
# ---- the crowd
def loop(x,s,a=0,xf=1.5): x=x[int(a*SR):int((a+s+xf)*SR)]; n,k=int(s*SR),int(xf*SR); w=np.linspace(0,np.pi/2,k)[:,None]; y=x[:n].copy(); y[:k]=y[:k]*np.sin(w)+x[n:n+k]*np.cos(w); return np.concatenate([y,y[:int(.25*SR)]])
save('bed1',loop(F(load(L+'murmur.mp3',2),'high',110),11,.3),80,rms=-20,sr=32000)
save('bed2',loop(F(load(A+'ambience/ambience-low.flac'),'low',5200),23,2),56,rms=-20,sr=32000)
save('live',loop(F(load(A+'ambience/ambience-high.flac'),'high',120),19,3),56,rms=-20,sr=32000)
def cut(f,a,b,i=.05,o=.6,ch=2): x=load(f,ch); return fade(F(x[int(a*SR):int(b*SR)],'high',110),i,o)
C=dict(br=80,rms=-15,sr=32000)
save('clap1',cut(A+'cheer-small/cheer-small-2.flac',0,2.8,.03,.9,1),64,rms=-16,sr=32000); save('clap2',cut(A+'cheer-small/cheer-small-3.flac',0,3.3,.1,1,1),64,rms=-16,sr=32000)
save('cheer1',cut(A+'cheer-big/cheer-big-2.flac',0,3.4,.03,1.3,1),64,rms=-15,sr=32000); save('cheer2',cut(G+'roar_1.ogg',.6,6.4,.1,2),**C); save('cheer3',cut(L+'favorite.mp3',.3,3.7,.04,1.4),**C)
save('hr1',cut(L+'ooh_to_cheer.mp3',3.2,14.4,.25,3),**C); save('hr2',cut(G+'goal_3.ogg',0,9.6,.08,3),**C)
save('rise',cut(L+'ooh_to_cheer.mp3',.9,4.6,.5,1.2),**C); save('let',cut(L+'ooh_to_groan.mp3',2.2,5.9,.15,1.2),**C)
save('groan1',cut(A+'groan/groan-2.flac',0,2.9,.05,.9,1),64,rms=-16,sr=32000); save('groan2',cut(L+'groan.mp3',.2,2.9,.05,.9),64,rms=-16,sr=32000); save('ooh',cut(G+'ooh_1.ogg',.6,4.2,.2,1.4),64,rms=-16,sr=32000)
save('beat',cut(L+'clap_rythm.mp3',0,3.7,.15,.5),64,rms=-18,sr=32000)
# ---- the organ, through the park's horns
def horns(x): x=F(F(x,'high',190),'low',4300); return park(np.tanh(1.4*N(x)),.55,.12,1.5)
# a tonewheel organ is sine waves added together, so this is built the way the instrument itself works: drawbars, a click on each key, and the turning speaker
BAR=[(.5,.75),(1.5,.55),(1,1),(2,.62),(3,.42),(4,.30),(5,.10),(6,.14),(8,.16)]
def key(f,d,seed):
    r=np.random.default_rng(seed); n=int((d+.05)*SR); t=np.arange(n)/SR; y=np.zeros(n)
    for m,g in BAR:
        if f*m<6500: y+=g*np.sin(2*np.pi*f*m*(1+r.normal(0,.0006))*t+r.random()*6.28)
    y+=.9*np.sin(2*np.pi*f*3*t)*np.exp(-t*9); e=np.minimum(1,t/.004)*np.clip((d+.03-t)/.03,0,1); c=F(r.normal(0,1,n),'high',2200)*np.exp(-t*700)*.6; return (y+c)*e
def organ(notes,beat,tr=0):
    end=max(t+d for t,d,_ in notes)*beat+.3; x=np.zeros(int(end*SR)); 
    for i,(t,d,ks) in enumerate(notes):
        for j,k in enumerate(ks): y=key(261.63*2**((k+tr)/12),d*beat*.93,i*17+j); o=int((t*beat+j*.004)*SR); x[o:o+len(y)]+=y[:len(x)-o]*(1 if j==0 else .42)
    x=np.tanh(.9*x/np.abs(x).max()*1.5); t=np.arange(len(x))/SR; hi=F(x,'high',800); lo=x-hi; w=6.6
    dl=(.00035+.00030*np.sin(2*np.pi*w*t))*SR; q=np.arange(len(x)); hi=np.interp(q-dl,q,hi)*(1+.28*np.sin(2*np.pi*w*t+1.2)); lo=lo*(1+.12*np.sin(2*np.pi*5.7*t)); return lo+hi
CM,FM,G7,AM,DM=(-12,-8,-5),(-7,-3,0),(-5,-1,2),(-15,-12,-8),(-10,-7,-3)
R1=[(0,.5,(7,)+CM),(.5,.5,(9,)),(1,.5,(12,)+CM),(1.5,1,(16,)),(2.5,.5,(14,)+G7),(3,.5,(12,)),(3.5,1.6,(14,7)+G7)]
R2=[(0,1,(12,)+CM),(1,.5,(12,)),(1.5,.5,(9,)+FM),(2,.5,(7,)),(2.5,.5,(9,)+FM),(3,1,(12,)+CM),(4,.5,(7,)+G7),(4.5,.5,(11,)),(5,1.8,(12,7,4)+CM)]
R3=[(i*.5,.4,(k,)+c) for i,(k,c) in enumerate(((0,CM),(4,()),(7,CM),(12,()),(9,FM),(5,()),(9,FM),(14,()),(11,G7),(7,()),(11,G7),(17,())))]+[(6,1.8,(16,12,7)+CM)]
R4=[(0,.33,(7,)+AM),(.33,.33,(12,)),(.67,.33,(16,)),(1,1,(19,)+AM),(2,.33,(17,)+DM),(2.33,.33,(16,)),(2.67,.33,(14,)),(3,1,(17,)+DM),(4,.33,(16,)+G7),(4.33,.33,(14,)),(4.67,.33,(11,)),(5,1.8,(12,7)+CM)]
save('organ1',horns(organ(R1,.40,2)),64,rms=-18,sr=32000); save('organ2',horns(organ(R2,.36,-1)),64,rms=-18,sr=32000); save('organ3',horns(organ(R3,.36,3)),64,rms=-18,sr=32000); save('organ4',horns(organ(R4,.42,0)),64,rms=-18,sr=32000)
# the chorus everyone sings, words and music from 1908, for the last inning
TM=[(0,2,(0,)+CM),(2,1,(12,)),(3,1,(9,)+CM),(4,1,(7,)),(5,1,(4,)),(6,3,(7,)+G7),(9,3,(2,)+G7),(12,2,(0,)+CM),(14,1,(12,)),(15,1,(9,)+CM),(16,1,(7,)),(17,1,(4,)),(18,4.5,(7,2)+G7)]
save('sing',horns(organ(TM,.36,2)),64,rms=-18,sr=32000)
WIN=[(0,.5,(7,)+CM),(.5,.5,(12,)),(1,.5,(16,)),(1.5,1,(19,12)+CM),(2.5,.5,(17,)+FM),(3,.5,(21,)),(3.5,1,(19,)+CM),(4.5,.5,(14,)+G7),(5,.5,(19,)),(5.5,2.6,(24,19,16,12)+CM)]
save('win',horns(organ(WIN,.36,0)),64,rms=-17,sr=32000)
# ---- fireworks over the river
def shell(seed):
    r=np.random.default_rng(seed); n=int(2.4*SR); t=np.arange(n)/SR; th=F(r.normal(0,1,n),'low',130,3)*np.exp(-t*5)*np.minimum(1,t/.004); cr=np.zeros(n); k=r.random(n)<.0016*np.exp(-((t-.75)/.42)**2); cr[k]=r.normal(0,1,k.sum()); cr=F(F(cr,'high',1500),'low',7000); return park(N(th)+.55*N(cr),.5,.2,.8)
for i in range(2): save(f'boom{i+1}',shell(40+i),64,peak=.8,sr=32000)
# ---- the umpire. Real recorded calls where there are any; the rest is a computer voice pushed up into a yell and matched to the real one
real=load(A+'ump-strike3/ump-strike3-2.flac')[:,0]; r1=load(A+'ump-strike3/ump-strike3-1.flac')[:,0]; b4=load(A+'ump-ball4/ump-ball4-1.flac')[:,0]
def call(x,wet=.34): return park(fade(F(F(x,'high',150),'low',7800),.004,.06),wet,.10,.9)
U=dict(br=96,rms=-13)
save('out1',call(real[int(.36*SR):]),**U); save('out2',call(rate(real[int(.36*SR):],.955)),**U); save('k1',call(r1[int(.03*SR):]),**U)
def say(v,w,pk,h,end=.5,rasp=.5): x,sr=sf.read(f'raw/{v}_{w}.wav'); return squash(match(yell(trim(x),sr,pk,h,end,rasp),real))
save('strike1',call(say('fenrir','strike',300,1.2)),**U); save('strike2',call(say('fenrir','strike',262,1.7,.55,.6)),**U); save('strike3',call(say('fenrir','strike',330,.8,.45,.6)),**U)
save('k2',call(say('fenrir','three',290,1.4,.45,.6)),**U); save('foul',call(say('fenrir','ft',210,.3,.6,.3)),**U); save('play',call(say('fenrir','play',260,1.3,.5,.5)),**U); save('out3',call(say('fenrir','out',300,1.6,.45,.6)),**U)
tot=sum(os.path.getsize(OUT+'/'+f) for f in os.listdir(OUT)); print(len(os.listdir(OUT)),'files',tot//1024,'KB')

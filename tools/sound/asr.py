import sys,subprocess,glob,numpy as np,sherpa_onnx
d=glob.glob('m/sherpa*small*')[0]
R=sherpa_onnx.OfflineRecognizer.from_whisper(encoder=d+'/small.en-encoder.int8.onnx',decoder=d+'/small.en-decoder.int8.onnx',tokens=d+'/small.en-tokens.txt',num_threads=4,tail_paddings=2000)
def hear(f,a=None,b=None,x=None):
    if x is None:
        c=['ffmpeg','-v','error']+(['-ss',str(a)] if a else [])+['-i',f]+(['-t',str(b-(a or 0))] if b else [])+['-ac','1','-ar','16000','-f','f32le','-']
        x=np.frombuffer(subprocess.run(c,capture_output=True).stdout,np.float32)
    x=np.concatenate([np.zeros(6400,np.float32),x,np.zeros(9600,np.float32)]); s=R.create_stream(); s.accept_waveform(16000,x); R.decode_stream(s); return s.result.text.strip()
if __name__=='__main__':
    for q in sys.argv[1:]:
        p=q.split('@'); a,b=(map(float,p[1].split('-')) if len(p)>1 else (None,None)); print(p[0].split('/')[-1],a,b,'=>',hear(p[0],a,b))

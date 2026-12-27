import sherpa_onnx,glob,numpy as np,soundfile as sf
d=glob.glob('m/kokoro*')[0]
T=sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(model=d+'/model.onnx',voices=d+'/voices.bin',tokens=d+'/tokens.txt',data_dir=d+'/espeak-ng-data',lexicon=d+'/lexicon-us-en.txt'),num_threads=4)))
import os; os.makedirs('raw',exist_ok=True)
for sid,n in ((11,'adam'),(12,'echo'),(13,'eric'),(14,'fenrir'),(15,'liam'),(16,'michael'),(17,'onyx'),(18,'puck')):
    for k,w in (('strike','Strike!'),('three','Strike three!'),('out',"He's out!"),('ball','Ball!'),('foul','Foul ball!'),('safe','Safe!'),('four','Ball four! Take your base.'),('play','Play ball!')):
        a=T.generate(w,sid=sid,speed=.9); sf.write(f'raw/{n}_{k}.wav',np.array(a.samples),a.sample_rate)
print('done')

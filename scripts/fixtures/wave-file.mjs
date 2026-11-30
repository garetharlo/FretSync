export function waveFile(duration,rate,sample,channels=1){
 const frames=Math.ceil(duration*rate),wav=Buffer.alloc(44+frames*channels*2);
 wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
 wav.writeUInt16LE(1,20);wav.writeUInt16LE(channels,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*channels*2,28);
 wav.writeUInt16LE(channels*2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*channels*2,40);
 const pcm=value=>Math.round(Math.max(-1,Math.min(1,value))*32767);
 for(let i=0;i<frames;i++){
  const frame=sample(i/rate,i);
  if(channels===1)wav.writeInt16LE(pcm(frame),44+i*2);
  else for(let ch=0;ch<channels;ch++)wav.writeInt16LE(pcm(frame[ch]),44+(i*channels+ch)*2);
 }
 return wav;
}

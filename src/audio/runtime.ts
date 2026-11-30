export class AudioRuntime {
 private audio:AudioContext|undefined;
 private stoppers=new Set<()=>void>();
 get context(){if(!this.audio){const Constructor=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext;if(!Constructor)throw new Error('This browser cannot start the audio engine. Try a current browser.');this.audio=new Constructor()}return this.audio}
 async unlock(){await this.context.resume()}
 onStop(stop:()=>void){this.stoppers.add(stop);return ()=>this.stoppers.delete(stop)}
 stop(){this.stoppers.forEach(stop=>stop())}
 get time(){return this.audio?.currentTime||0}
 tone(frequency:number,duration=.9){void this.unlock();const ctx=this.context,osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='triangle';osc.frequency.value=frequency;gain.gain.setValueAtTime(0,ctx.currentTime);gain.gain.linearRampToValueAtTime(.17,ctx.currentTime+.015);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+duration);osc.connect(gain);gain.connect(ctx.destination);osc.start();osc.stop(ctx.currentTime+duration);const stop=()=>{try{osc.stop()}catch{}};const off=this.onStop(stop);osc.onended=()=>{off();osc.disconnect();gain.disconnect()}}
}
export const audioRuntime=new AudioRuntime();

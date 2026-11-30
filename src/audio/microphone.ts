export type MicrophoneState='off'|'asking'|'listening'|'denied'|'missing'|'busy'|'unsupported'|'error';
export class MicrophoneManager {
 private stream:MediaStream|undefined;private pending:{promise:Promise<MediaStream>;token:number}|undefined;private generation=0;
 state:MicrophoneState='off';onState=(state:MicrophoneState)=>{};
 constructor(private request:((constraints:MediaStreamConstraints)=>Promise<MediaStream>)|undefined=globalThis.navigator?.mediaDevices?.getUserMedia?.bind(globalThis.navigator.mediaDevices)){}
 private set(state:MicrophoneState){this.state=state;this.onState(state)}
 async start():Promise<MediaStream>{
  if(this.stream?.active)return this.stream;
  if(this.pending){
   if(this.pending.token===this.generation)return this.pending.promise;
   const token=this.generation;
   await this.pending.promise.catch(()=>{});
   if(token!==this.generation)throw new Error('Microphone request cancelled');
   return this.start();
  }
  if(!this.request){this.set('unsupported');throw new Error('Microphone unavailable')}
  const token=++this.generation;this.set('asking');
  const pending=this.request({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false}).then(stream=>{if(token!==this.generation){stream.getTracks().forEach(t=>t.stop());throw new Error('Microphone request cancelled')};this.stream=stream;stream.getTracks().forEach(t=>t.addEventListener('ended',()=>{if(this.stream===stream)this.stop()}));this.set('listening');return stream}).catch(error=>{if(token===this.generation){const name=error?.name;this.set(name==='NotAllowedError'||name==='SecurityError'?'denied':name==='NotFoundError'?'missing':name==='NotReadableError'?'busy':'error')}throw error}).finally(()=>{if(this.pending?.promise===pending)this.pending=undefined});
  this.pending={promise:pending,token};return pending;
 }
 stop(){this.generation++;const stream=this.stream;this.stream=undefined;stream?.getTracks().forEach(t=>t.stop());this.set('off')}
}
export const microphone=new MicrophoneManager();

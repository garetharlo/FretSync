// Install these before importing TensorFlow: asynchronous driver failures may
// escape the awaited inference promise and otherwise never reach the page.
let failed=false;
function report(error:unknown){if(failed)return;failed=true;self.postMessage({type:'error',message:error instanceof Error?`${error.name}: ${error.message}`:String(error)})}
self.addEventListener('unhandledrejection',event=>{event.preventDefault();report(event.reason)});
self.addEventListener('error',event=>{event.preventDefault();report(event.error||event.message)});
let runtime:Promise<typeof import('./inference')>|undefined;
let readyBackend:string|undefined;
self.onmessage=async({data})=>{
 try{
  const engine=await (runtime??=import('./inference'));
  if(data.type==='probe'){
   await engine.probeBackend(data.backend,data.wasm);readyBackend=data.backend;
   if(!failed)self.postMessage({type:'ready',backend:data.backend});
  }else if(data.type==='run'){
   if(readyBackend!==data.backend)throw new Error('Backend was not probed');
   const result=await engine.transcribe(new Float32Array(data.samples),data.model,data.wasm,
    p=>{if(!failed)self.postMessage({type:'progress',progress:p})},()=>{},data.backend,
    ()=>{if(!failed)self.postMessage({type:'model-ready'})});
   if(!failed)self.postMessage({type:'done',...result});
  }
 }catch(error){report(error)}
};
export {};

// Runs the line-up engine (src/lineup/index.ts) off the page. The engine is found with a glob so this file still builds while the engine is
// not there: then it answers "missing" and the app says plainly that nothing was lined up.
import type {LineUpInput,LineUpMessage} from './lineUpAdapter';

interface Engine {lineUp(input:LineUpInput,onProgress?:(fraction:number)=>void):Record<string,unknown>}
const engines=import.meta.glob('../lineup/index.ts') as Record<string,()=>Promise<Partial<Engine>>>;
const send=(message:LineUpMessage)=>self.postMessage(message);

self.onmessage=async({data}:MessageEvent<LineUpInput>)=>{
 const load=Object.values(engines)[0];
 let engine:Partial<Engine>|undefined;
 try{engine=load?await load():undefined}catch{engine=undefined}
 if(!engine||typeof engine.lineUp!=='function'){send({type:'missing'});return}
 try{
  const result=engine.lineUp(data,fraction=>send({type:'progress',fraction}));
  send({type:'done',result:result as never});
 }catch(error){send({type:'error',message:error instanceof Error?error.message:String(error)})}
};
export {};

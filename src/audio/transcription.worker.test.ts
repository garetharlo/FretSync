import {afterEach,describe,it,expect,vi} from 'vitest';
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules()});
describe('worker global error reporting',()=>{
 it.each(['unhandledrejection','error'])('forwards %s to the parent once',async kind=>{
  vi.resetModules();const handlers:Record<string,(event:any)=>void>={},postMessage=vi.fn(),preventDefault=vi.fn();
  vi.stubGlobal('self',{addEventListener:(name:string,fn:(e:any)=>void)=>handlers[name]=fn,postMessage,onmessage:null});
  await import('./transcription.worker');
  const error=new ReferenceError('window is not defined');handlers[kind]({reason:error,error,message:error.message,preventDefault});
  handlers[kind]({reason:error,error,message:error.message,preventDefault});
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({type:'error',message:'ReferenceError: window is not defined'});expect(preventDefault).toHaveBeenCalled();
 });
});

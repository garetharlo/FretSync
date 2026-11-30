import {afterEach,describe,expect,it,vi} from 'vitest';

vi.mock('./appMode',()=>({isNativeApp:()=>true}));
import {OfflineManager} from './offline';

afterEach(()=>vi.unstubAllGlobals());

describe('offline helper in the native app',()=>{
 it('registers nothing, removes an old helper and says the app works without internet',async()=>{
  const unregister=vi.fn(async()=>true),register=vi.fn();
  vi.stubGlobal('window',new EventTarget());
  vi.stubGlobal('navigator',{serviceWorker:{register,getRegistrations:async()=>[{unregister}]}});
  const manager=new OfflineManager(),seen:[string,boolean][]=[];
  manager.onStatus=(message,ready)=>{seen.push([message,ready])};
  await manager.start();
  expect(register).not.toHaveBeenCalled();
  expect(unregister).toHaveBeenCalledTimes(1);
  expect(seen).toEqual([['Works without internet',true]]);
 });
});

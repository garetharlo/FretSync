import {createHash,webcrypto} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {describe,it,expect,vi} from 'vitest';
import {makeServiceWorker} from '../../scripts/offline-source.mjs';
function harness(active=true,records=new Map<string,Response>()){const handlers:Record<string,(event:any)=>void>={},base='https://example.test/studio/';const files=['index.html','assets/main.js','model/model.json','model/weights.bin','wasm/core.wasm'];const cache={addAll:vi.fn(async(urls:string[])=>urls.forEach(url=>records.set(url,new Response(url)))),put:vi.fn(async(url:string,response:Response)=>{records.set(url,response)}),match:vi.fn(async(req:string|{url:string},options?:{ignoreSearch?:boolean;ignoreVary?:boolean})=>{const url=typeof req==='string'?req:req.url;if(typeof req!=='string'&&url.endsWith('.js')&&!options?.ignoreVary)return undefined;return records.get(options?.ignoreSearch?url.split('?')[0]:url)?.clone()})};const caches={open:vi.fn(async()=>cache),delete:vi.fn(async()=>true),match:vi.fn(async()=>undefined)};const self={registration:{scope:base,active:active?{}:null},location:{origin:'https://example.test'},skipWaiting:vi.fn(async()=>{}),clients:{claim:vi.fn(async()=>{}),matchAll:vi.fn(async()=>[])},addEventListener:(name:string,handler:(e:any)=>void)=>handlers[name]=handler};const fetch=vi.fn<typeof globalThis.fetch>(async()=>{throw Error('network off')});runInNewContext(makeServiceWorker(files,'test',Object.fromEntries(files.map(f=>[f,createHash('sha256').update(base+f).digest('hex')]))),{self,caches,Response,URL,fetch,crypto:webcrypto});return{handlers,records,cache,caches,self,fetch,files,base}}
async function lifecycle(h:ReturnType<typeof harness>,kind:string){let work:Promise<any>|undefined;h.handlers[kind]({waitUntil:(p:Promise<any>)=>work=p});await work}
async function status(h:ReturnType<typeof harness>,type:'CHECK_OFFLINE'|'REPAIR_OFFLINE'){
 let work:Promise<void>|undefined;
 const reply=vi.fn();
 h.handlers.message({data:{type},ports:[{postMessage:reply}],waitUntil:(p:Promise<void>)=>work=p});
 await work;
 return reply.mock.lastCall?.[0];
}
describe('production offline package',()=>{
 it('caches every required file before marking offline-ready',async()=>{const h=harness();await lifecycle(h,'install');expect(h.records.size).toBe(h.files.length+1);expect(h.records.has(h.base+'__offline_ready__')).toBe(true);expect(h.self.skipWaiting).not.toHaveBeenCalled()});
 it('does not leave a ready marker after a failed install',async()=>{const h=harness();h.cache.addAll.mockRejectedValueOnce(new Error('network off'));await expect(lifecycle(h,'install')).rejects.toThrow();expect(h.caches.delete).toHaveBeenCalled();expect(h.records.has(h.base+'__offline_ready__')).toBe(false)});
 it('matches static module requests despite Vary: Origin',async()=>{const h=harness();await lifecycle(h,'install');let response:Promise<Response>|undefined;h.handlers.fetch({request:{method:'GET',url:h.base+'assets/main.js',mode:'cors'},respondWith:(p:Promise<Response>)=>response=p});expect(await(await response!).text()).toBe(h.base+'assets/main.js');expect(h.cache.match).toHaveBeenLastCalledWith(expect.anything(),{ignoreSearch:true,ignoreVary:true});expect(h.fetch).not.toHaveBeenCalled()});
 it('opens the app shell offline for a navigation with a query string',async()=>{const h=harness();await lifecycle(h,'install');let response:Promise<Response>|undefined;h.handlers.fetch({request:{method:'GET',url:h.base+'?diagnostics',mode:'navigate'},respondWith:(p:Promise<Response>)=>response=p});expect(await(await response!).text()).toBe(h.base+'index.html');expect(h.fetch).not.toHaveBeenCalled()});
 it('detects an incomplete package, repairs only the missing weights, and opens on a second offline run',async()=>{
  const h=harness();
  await lifecycle(h,'install');
  const weights=h.base+'model/weights.bin';
  h.records.delete(weights);
  expect(await status(h,'CHECK_OFFLINE')).toMatchObject({ready:false});
  expect(await status(h,'REPAIR_OFFLINE')).toMatchObject({ready:false});
  expect(h.records.has(weights)).toBe(false);

  h.fetch.mockClear().mockResolvedValueOnce(new Response(weights));
  expect(await status(h,'REPAIR_OFFLINE')).toMatchObject({ready:true});
  expect(h.fetch).toHaveBeenCalledExactlyOnceWith(weights,{cache:'reload'});

  // Restart the service worker with the recovered CacheStorage and its default
  // network failure. A stale ambient fetch mock cannot make the launch pass.
  const restarted=harness(true,h.records);
  expect(await status(restarted,'CHECK_OFFLINE')).toMatchObject({ready:true});
  const requests=[{url:h.base+'?diagnostics',mode:'navigate',expected:h.base+'index.html'},
   ...h.files.map(file=>({url:h.base+file,mode:'cors',expected:h.base+file}))];
  for(const {url,mode,expected} of requests){
   let response:Promise<Response>|undefined;
   restarted.handlers.fetch({request:{method:'GET',url,mode},respondWith:(p:Promise<Response>)=>response=p});
   expect(await(await response!).text()).toBe(expected);
  }
  expect(restarted.fetch).not.toHaveBeenCalled();
 });
 it('does not cache a success response for a different app version',async()=>{
  const h=harness();
  await lifecycle(h,'install');
  h.records.delete(h.base+'index.html');
  h.fetch.mockResolvedValueOnce(new Response('different app'));
  const postMessage=vi.fn();
  let work:Promise<void>|undefined;
  h.handlers.message({data:{type:'REPAIR_OFFLINE'},ports:[{postMessage}],waitUntil:(p:Promise<void>)=>work=p});
  await work;
  expect(postMessage).toHaveBeenCalledWith({ready:false,version:'test'});
  expect(h.records.has(h.base+'index.html')).toBe(false);
 });
 it('activates an update only after the user-approved message',async()=>{const h=harness();await lifecycle(h,'install');expect(h.self.skipWaiting).not.toHaveBeenCalled();h.handlers.message({data:{type:'APPLY_UPDATE'}});expect(h.self.skipWaiting).toHaveBeenCalledTimes(1)});
 it('does not intercept other origins or write requests',()=>{const h=harness(),respondWith=vi.fn();h.handlers.fetch({request:{method:'GET',url:'https://other.test/a'},respondWith});h.handlers.fetch({request:{method:'POST',url:h.base},respondWith});expect(respondWith).not.toHaveBeenCalled()});
});

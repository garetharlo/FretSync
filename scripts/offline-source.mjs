export function makeServiceWorker(files,version,hashes={}){return `const CACHE='fretsync-static-${version}';
const FILES=${JSON.stringify(files)};
const HASHES=${JSON.stringify(hashes)};
const url=(file)=>new URL(file,self.registration.scope).href;
const marker=url('__offline_ready__');
async function repair(cache){
 for(const file of FILES){
  if(await cache.match(url(file)))continue;
  const response=await fetch(url(file),{cache:'reload'});
  if(!response.ok)throw Error('Required offline file unavailable');
  if(HASHES[file]){
   const hash=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer());
   const actual=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
   if(actual!==HASHES[file])throw Error('Required offline file belongs to a different release');
  }
  await cache.put(url(file),response);
 }
 await cache.put(marker,new Response('ready'));
}
async function ready(cache){
 if(!await cache.match(marker))return false;
 for(const file of FILES)if(!await cache.match(url(file)))return false;
 return true;
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 try{const cache=await caches.open(CACHE);await cache.addAll(FILES.map(url));await cache.put(marker,new Response('ready'));if(!self.registration.active)await self.skipWaiting()}catch(error){await caches.delete(CACHE);throw error}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim();for(const client of await self.clients.matchAll())client.postMessage({type:'OFFLINE_READY'});
 // Keep prior static packages so already-open practice tabs retain their lazy chunks.
 // Browser storage is managed explicitly rather than deleting an active tab's assets.
})()));
self.addEventListener('message',event=>{
 if(event.data?.type==='APPLY_UPDATE')self.skipWaiting();
 if(event.data?.type==='CHECK_OFFLINE'||event.data?.type==='REPAIR_OFFLINE')event.waitUntil((async()=>{
  let complete=false;
  try{
   const cache=await caches.open(CACHE);
   if(event.data.type==='REPAIR_OFFLINE')await repair(cache);
   complete=await ready(cache);
  }catch{}
  event.ports[0]?.postMessage({ready:complete,version:'${version}'});
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request;if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE);const exact=await cache.match(request,{ignoreSearch:true,ignoreVary:true});if(exact)return exact;
 if(request.mode==='navigate'){const shell=await cache.match(url('index.html'));if(shell)return shell}
 // Hashed chunks from an older tab remain available after a user-approved update.
 const previous=await caches.match(request,{ignoreSearch:true,ignoreVary:true});if(previous)return previous;
 return fetch(request);
 })());
});`;}

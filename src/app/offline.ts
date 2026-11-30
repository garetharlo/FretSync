import {en} from '../content/en';
import {isNativeApp} from './appMode';
export class OfflineManager {
 private registration:ServiceWorkerRegistration|undefined;
 private installPrompt:any;
 private checkRevision=0;
 private repairing=false;
 onStatus=(message:string,ready:boolean)=>{};
 onUpdate=(available:boolean)=>{};
 onInstall=(available:boolean)=>{};

 constructor(){
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();this.installPrompt=event;this.onInstall(true)});
  window.addEventListener('appinstalled',()=>{this.installPrompt=undefined;this.onInstall(false)});
 }

 async start(){
  // Inside the phone app the app's files are already on the device: no offline helper is needed, and one left over is removed.
  if(isNativeApp()){
   try{for(const registration of await navigator.serviceWorker?.getRegistrations?.()??[])await registration.unregister()}catch{}
   this.onStatus(en.offline.inApp,true);
   return;
  }
  if(import.meta.env.DEV){this.onStatus('Offline install is available in the production build',false);return}
  if(!('serviceWorker' in navigator)){this.onStatus(en.offline.unsupported,false);return}
  this.onStatus(en.offline.preparing,false);
  try{
   const sw=navigator.serviceWorker;
   const registration=await sw.register(import.meta.env.BASE_URL+'sw.js',{scope:import.meta.env.BASE_URL});
   if(this.registration!==registration){
    this.registration=registration;
    sw.addEventListener('message',event=>{if(event.data?.type==='OFFLINE_READY')this.inspect()});
    sw.addEventListener('controllerchange',()=>this.inspect());
    const watchInstall=()=>registration.installing?.addEventListener('statechange',event=>{
     const worker=event.currentTarget as ServiceWorker;
     if(worker.state==='installed')this.inspect();
     if(worker.state==='redundant')this.onStatus(en.offline.error,false);
    });
    registration.addEventListener('updatefound',watchInstall);
    watchInstall();
   }
   this.inspect();
  }catch{this.onStatus(en.offline.error,false)}
 }

 async retry(){
  if(!this.registration){await this.start();return}
  this.repairing=true;
  this.onStatus(en.offline.preparing,false);
  try{
   if(this.registration.active){
    if(await this.check(true))return;
   }
   await this.registration.update();
   if(this.registration.waiting)this.onUpdate(true);
   else if(!this.registration.installing)this.onStatus(en.offline.error,false);
  }catch{this.onStatus(en.offline.error,false)}
  finally{this.repairing=false}
 }

 private inspect(){
  this.onUpdate(!!this.registration?.waiting);
  if(!this.repairing)void this.check(false);
 }

 private check(repair:boolean){
  const worker=this.registration?.active;
  if(!worker)return Promise.resolve(false);
  const revision=++this.checkRevision;
  const channel=new MessageChannel();
  return new Promise<boolean>(resolve=>{
   const finish=(ready:boolean)=>{
    clearTimeout(timeout);
    channel.port1.close();
    if(revision===this.checkRevision)this.onStatus(ready?en.offline.ready:en.offline.error,ready);
    resolve(ready);
   };
   const timeout=setTimeout(()=>finish(false),repair?90000:5000);
   channel.port1.onmessage=({data})=>finish(data.ready===true);
   try{worker.postMessage({type:repair?'REPAIR_OFFLINE':'CHECK_OFFLINE'},[channel.port2])}catch{finish(false)}
  });
 }

 async install(){if(this.installPrompt){await this.installPrompt.prompt();this.installPrompt=undefined;this.onInstall(false)}else this.onStatus(en.offline.manual,false)}
 applyUpdate(){
  const waiting=this.registration?.waiting;
  if(!waiting){this.onUpdate(false);return}
  this.onUpdate(false);
  navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
  waiting.postMessage({type:'APPLY_UPDATE'});
 }
}

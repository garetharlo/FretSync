import {getSettings,saveSettings} from '../storage/database';
import {DEFAULT_SETTINGS,validSettings,type AppSettings} from './settings';
export class SettingsStore {
 value=validSettings(DEFAULT_SETTINGS);private listeners=new Set<(s:AppSettings)=>void>();
 private saving=Promise.resolve();
 sessionOnly=false;
 onStorageUnavailable=()=>{};
 async init(){
  try{this.apply(await getSettings())}catch(error){this.useSessionOnly(error)}
  return this.value;
 }
 apply(patch:Partial<AppSettings>){
  this.value=validSettings({...this.value,...patch});
  this.listeners.forEach(fn=>fn(this.value));
  window.dispatchEvent(new CustomEvent('fretsync:settings',{detail:this.value}));
 }
 async set(patch:Partial<AppSettings>){
  this.apply(patch);
  const next=this.value;
  this.saving=this.saving.then(async()=>{
   if(this.sessionOnly)return;
   try{await saveSettings(next)}catch(error){this.useSessionOnly(error)}
  });
  await this.saving;
  return next;
 }
 flush(){return this.saving}
 private useSessionOnly(error:unknown){
  if(this.sessionOnly)return;
  console.warn(error);
  this.sessionOnly=true;
  this.onStorageUnavailable();
 }
 subscribe(fn:(s:AppSettings)=>void){this.listeners.add(fn);return ()=>this.listeners.delete(fn)}
}
export const settingsStore=new SettingsStore();

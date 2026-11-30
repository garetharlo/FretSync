import {validSettings,type AppSettings} from '../app/settings';
import type {SettingsStore} from '../app/settingsStore';
import {updateSong,type SongRecord} from '../storage/database';

export class SongSelection {
 hash='';
 private name:string|null=null;
 get identity(){return this.hash?{hash:this.hash,name:this.name}:null}

 constructor(private settings:SettingsStore){}

 activate(song:SongRecord){
  this.hash=song.hash;
  this.name=song.name;
  this.settings.apply({
   tuningName:song.tuningName,
   capo:song.capo,
   customTuning:song.customTuning??this.settings.value.customTuning
  });
 }

 clear(){this.hash='';this.name=null}

 async edit(patch:Partial<AppSettings>,expectedHash=this.hash){
  if(expectedHash!==this.hash)return false;
  const hash=this.hash;
  const previous=this.settings.value;
  const {tuningName,capo,customTuning}=validSettings({...previous,...patch});
  const setupChanged=tuningName!==previous.tuningName||capo!==previous.capo||
   customTuning.some((note,index)=>note!==previous.customTuning[index]);
  if(hash&&setupChanged&&!this.settings.sessionOnly){
   await updateSong(hash,{tuningName,capo,customTuning,tuningChosen:true});
  }
  if(this.hash===hash)await this.settings.set(patch);
  return true;
 }
}

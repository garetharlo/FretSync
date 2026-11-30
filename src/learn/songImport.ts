import {songCopy} from '../content/en';

export class SongImport {
 private revision=0;
 private fileRead:Promise<void>|undefined;

 cancel(){this.revision++}

 async readFile<T>(isCurrent:()=>boolean,read:()=>Promise<T>,waiting:()=>void){
  while(this.fileRead){
   waiting();
   await this.fileRead;
   if(!isCurrent())return;
  }
  let release!:()=>void;
  this.fileRead=new Promise(done=>{release=done});
  try{return await read()}
  finally{this.fileRead=undefined;release()}
 }

 async run<T>(
  prepare:(isCurrent:()=>boolean)=>Promise<T>,
  commit:(prepared:T)=>void,
  report:(message:string)=>void,
  hasPrevious:()=>boolean,
  finish:()=>void
 ){
  const revision=++this.revision;
  const isCurrent=()=>revision===this.revision;
  try{
   const prepared=await prepare(isCurrent);
   if(isCurrent())commit(prepared);
  }catch(error){
   if(!isCurrent())return;
   console.warn(error);
   const message=error instanceof SongImportError?error.message:songCopy.searchError;
   report(hasPrevious()?message+' '+songCopy.previousKept:message);
  }finally{
   if(isCurrent())finish();
  }
 }
}

export class SongImportError extends Error {}

export interface PracticeProgress {
 days: Record<string,string[]>;
 changes: Record<string,ChangeResult[]>;
}
export interface ChangeResult {day: string; count: number}
const isDay=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
const entries=(value:unknown)=>value&&typeof value==='object'?Object.entries(value):[];
const safeKey=(key:string)=>/^[a-zA-Z0-9:_-]{1,75}$/.test(key)&&!Object.hasOwn(Object.prototype,key);
const validResult=(result:unknown):result is ChangeResult=>{
 const r=result as Partial<ChangeResult>|null;
 return !!r&&isDay(r.day)&&typeof r.count==='number'&&Number.isInteger(r.count)&&r.count>=0&&r.count<=999;
};

export function practiceDay(now = new Date()) {
 return [now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
}
export function normalizePracticeProgress(value:unknown):PracticeProgress {
 const progress=value as Partial<PracticeProgress>|null;
 return {
  days:Object.fromEntries(entries(progress?.days).filter(([key,days])=>safeKey(key)&&Array.isArray(days))
   .map(([key,days])=>[key,[...new Set((days as unknown[]).filter(isDay))].sort()])),
  changes:Object.fromEntries(entries(progress?.changes).filter(([key,results])=>safeKey(key)&&Array.isArray(results))
   .map(([key,results])=>[key,results.filter(validResult).map(({day,count}:ChangeResult)=>({day,count}))]))
 };
}
export const pairKey=(first:string,second:string)=>[first,second].sort().join(':');
export function togglePracticeDay(progress:PracticeProgress, item:string, day=practiceDay()):PracticeProgress {
 const days=progress.days[item]??[];
 return {...progress,days:{...progress.days,[item]:days.includes(day)?days.filter(d=>d!==day):[...days,day]}};
}
export function addChangeResult(progress:PracticeProgress, pair:string, count:number, day=practiceDay()):PracticeProgress {
 if(!validResult({day,count}))return progress;
 return {...progress,changes:{...progress.changes,[pair]:[...(progress.changes[pair]??[]),{day,count}]}};
}

export function mergePracticeProgress(local:PracticeProgress,incoming:PracticeProgress):PracticeProgress {
 const days={...local.days};
 for(const [item,dates] of Object.entries(incoming.days))days[item]=[...new Set([...(days[item]??[]),...dates])].sort();
 const changes={...local.changes};
 const key=({day,count}:ChangeResult)=>day+':'+count;
 for(const [pair,results] of Object.entries(incoming.changes)){
  const attempts=changes[pair]??[];
  const seen=new Map<string,number>();
  for(const result of attempts)seen.set(key(result),(seen.get(key(result))??0)+1);
  const extra=results.filter(result=>{
   const id=key(result),copies=seen.get(id)??0;
   seen.set(id,copies-1);
   return copies<=0;
  });
  changes[pair]=[...attempts,...extra].sort((a,b)=>a.day.localeCompare(b.day));
 }
 return {days,changes};
}

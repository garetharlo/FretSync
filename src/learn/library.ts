/** The songs kept on this device. One song is one notes file plus one recording. */
export const entryKey=(notes:string|null,audio:string|null)=>(notes??'')+'|'+(audio??'');

/** What the list needs to know about a song kept on the device (no audio bytes). `notes` is null for a recording with no tab yet. */
export interface KeptInfo {key:string;title:string;duration:number;notes:string|null;audio:string;keptAt:number;lastOpened:number;timingChanged:boolean}

/** "Your songs": most recently opened first. */
export const keptRows=(kept:readonly KeptInfo[])=>[...kept].sort((a,b)=>b.lastOpened-a.lastOpened||a.title.localeCompare(b.title));

/** Home screen: the songs kept on this device, most recently opened first. */
export function keptHomeRows(kept:readonly KeptInfo[]){
 return keptRows(kept).map(r=>({key:r.key,title:r.title,duration:r.duration,hasTab:r.notes!==null,lastOpened:r.lastOpened}));
}

/** The name to show for an opened song: the kept title for its recording when there is one, otherwise the file name
 * without its extension and leading track or batch number ("01 - ", "1-", "04. ", "B072 - "). */
export function songDisplayName(name:string|null|undefined,kept:readonly Pick<KeptInfo,'audio'|'title'>[]=[]):string{
 if(!name)return '';
 const match=kept.find(k=>k.audio===name&&k.title);
 if(match)return match.title;
 const stem=name.replace(/\.(mp3|wav|flac|ogg|m4a|aac|opus)$/i,'');
 const title=stem.replace(/_+/g,' ').replace(/^\s*(?:(?:[A-Za-z]\d{2,3}|\d{1,3})\s*(?:[-._)]\s*)+|0\d\s+)/,'').replace(/\s+/g,' ').trim();
 return title||stem.trim()||name;
}

export const songLength=(seconds:number)=>seconds>0?Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0'):'';

export const audioType=(name:string)=>/\.flac$/i.test(name)?'audio/flac':/\.mp3$/i.test(name)?'audio/mpeg':/\.wav$/i.test(name)?'audio/wav':/\.ogg$/i.test(name)?'audio/ogg':'audio/mp4';


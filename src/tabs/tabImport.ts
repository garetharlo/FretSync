/** The plain rules behind "Add a tab file": which picked file is which, which parts can be shown, and the tab's tuning and capo. */
import type {TabNote} from './lineUpAdapter';
import type {ReadTab,TabTrackInfo} from './readTab';

export const TAB_FILE=/\.(gp3|gp4|gp5|gpx|gp)$/i;
const AUDIO_FILE=/\.(mp3|wav|flac|ogg|m4a|aac|opus)$/i;
export const TAB_MAX_BYTES=5*1024*1024;
/** The highest capo the app's own settings hold. */
const MAX_CAPO=12;

/** One recording and one Guitar Pro file at most. `other` is true when anything else, or two of a kind, was picked. */
export function sortPicked<T extends {name:string;type:string}>(files:readonly T[]):{audio?:T;tab?:T;other:boolean}{
 const tabs=files.filter(f=>TAB_FILE.test(f.name));
 const audio=files.filter(f=>!TAB_FILE.test(f.name)&&(AUDIO_FILE.test(f.name)||f.type.startsWith('audio/')));
 return {audio:audio[0],tab:tabs[0],other:tabs.length>1||audio.length>1||tabs.length+audio.length<files.length};
}

/** The neck has six strings, so only six-string parts can be chosen. */
export function sixStringParts(tracks:readonly TabTrackInfo[]):TabTrackInfo[]{
 return tracks.map(t=>t.strings===6?{...t}:{...t,usable:false,recommended:false});
}

/**
 * The part's tuning as the app holds it: open strings without the capo, string 1 (high e) first, and the capo's fret.
 * A file may also shift the whole part's pitch; the notes show it (each one sounds a fixed step away from its string and fret).
 */
export function partTuning(tab:Pick<ReadTab,'track'|'notes'>):{tuning:number[];capo:number}{
 const {tuning,capo}=tab.track;
 const steps=new Set(tab.notes.filter(n=>!n.technique.includes('harmonic')).map(n=>n.midi-n.fret-capo-tuning[n.string-1]));
 const step=steps.size===1?[...steps][0]:0;
 return {tuning:tuning.map(n=>n+step),capo};
}

/**
 * A tab counts frets from the capo; a notes file counts them from the nut. A harmonic sounds higher than where it is
 * fingered, so its pitch is set to the fingered one: the neck then shows the place the tab shows.
 */
export function notesFromNut(notes:readonly TabNote[],tuning:readonly number[],capo:number):TabNote[]{
 return notes.map(n=>{
  const fret=n.fret+capo,open=tuning[n.string-1];
  return {...n,fret,...(n.technique?.includes('harmonic')&&open!==undefined?{midi:open+fret}:{})};
 });
}

/** The capo saved with the song: none, or a fret the app can draw. */
export const savedCapo=(capo:number)=>Number.isInteger(capo)&&capo>0&&capo<=MAX_CAPO?capo:0;

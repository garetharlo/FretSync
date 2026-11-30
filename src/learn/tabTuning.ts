import {TUNING_PRESETS} from '../app/settings';
import type {SongRecord,SongSetup} from '../storage/database';
import type {PreparedMeta} from './preparedNotes';

/** The tuning a tab was written for, low string first like the app's tunings. Standard when the file does not say. */
export function tabOpenTuning(meta:Pick<PreparedMeta,'tuning'>|undefined):number[]{
 return meta?.tuning?[...meta.tuning].reverse():[...TUNING_PRESETS.Standard];
}

const same=(a:readonly number[],b:readonly number[])=>a.length===b.length&&a.every((n,i)=>n===b[i]);

/** The song set-up for a tab: its tuning (a preset when one matches, otherwise Custom) and its capo, if it names one. */
export function setupForTab(meta:Pick<PreparedMeta,'tuning'|'capo'>,keepCustom:number[]):SongSetup|null{
 if(!meta.tuning)return null;
 const open=tabOpenTuning(meta);
 const capo=meta.capo??0;
 const preset=Object.entries(TUNING_PRESETS).find(([,notes])=>same(notes,open));
 return preset?{tuningName:preset[0],capo,customTuning:[...keepCustom]}:{tuningName:'Custom',capo,customTuning:open};
}

/**
 * Whether opening a tab may set the song's tuning: only when the owner has never picked a tuning or capo for this song.
 * Songs saved before this was tracked count as never picked while they are still on the plain Standard set-up with no capo.
 */
export function mayTakeTabTuning(song:Pick<SongRecord,'tuningName'|'capo'|'tuningChosen'>|undefined){
 if(!song)return true;
 if(song.tuningChosen)return false;
 return song.tuningChosen===undefined?song.tuningName==='Standard'&&song.capo===0:true;
}

/**
 * Whether the tab's own strings and frets fit the app's current open tuning and capo: the capo (the file's frets are
 * counted from the nut) or false (the app places the notes itself). A file that names no capo fits only without one:
 * a file made without the capo in mind (such as a draft from audio) puts many notes high up the neck once each
 * fret is counted from the capo.
 */
export function tabPositionsFit(meta:Pick<PreparedMeta,'tuning'|'capo'>|undefined,open:readonly number[],capo:number):number|false{
 return capo===(meta?.capo??0)&&same(tabOpenTuning(meta),open)?capo:false;
}

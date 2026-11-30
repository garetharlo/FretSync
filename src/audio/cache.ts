import type {NoteEvent,Position} from '../guitar/fretboardMapper';
import {getRecord,putRecord,removeRecord} from '../storage/database';
import type {BarGrid} from './barGrid';
import type {PreparedMeta} from '../learn/preparedNotes';
export interface Saved {notes:NoteEvent[];fixes:Record<string,Position|'deleted'>;loop?:{start:number;end:number};bars?:BarGrid;mix?:boolean;prepared?:PreparedMeta;
 /** The owner's own line-up of the prepared tab with this recording; wins over a timing in the notes file. */
 timing?:{points:[number,number][]}}
export const getCached=(hash:string)=>getRecord<Saved>('tracks',hash);
export const saveCached=(hash:string,saved:Saved)=>putRecord('tracks',hash,saved);
export const deleteCached=(hash:string)=>removeRecord('tracks',hash);
export const noteKey=(n:NoteEvent)=>`${(n.fileStart??n.sourceStart??n.startTime).toFixed(5)}:${n.midiPitch}`;

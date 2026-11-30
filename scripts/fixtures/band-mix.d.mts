export const introLength:number;
export const duration:number;
export const tempo:number;
export const leadNotes:{midiPitch:number;startTime:number}[];
export const cleanNotes:{midiPitch:number;startTime:number}[];
export function makeBandMix():Uint8Array;

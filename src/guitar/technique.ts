/** Playing techniques a prepared notes file may add to a note. Anything else is ignored. */
export const TECHNIQUES=['bend','hammer','pull','slide','vibrato','harmonic','palm_mute','ghost'] as const;
export type Technique=typeof TECHNIQUES[number];

/** Keeps only the known technique names, once each, in a fixed order. Returns undefined when nothing usable is left. */
export function cleanTechnique(raw:unknown):Technique[]|undefined{
 if(!Array.isArray(raw))return undefined;
 const found=TECHNIQUES.filter(t=>raw.includes(t));
 return found.length?found:undefined;
}
/** A bend in semitones: a finite number above 0 and up to 4, otherwise ignored. */
export function cleanBend(raw:unknown):number|undefined{
 return typeof raw==='number'&&Number.isFinite(raw)&&raw>0&&raw<=4?raw:undefined;
}
/** The usual tab word for a bend: ½, full, 1½ and 2. */
export function bendWord(semitones:number){
 return semitones<=1.25?'½':semitones<=2.25?'full':semitones<=3.25?'1½':'2';
}

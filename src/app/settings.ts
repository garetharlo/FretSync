import {normalizePracticeProgress,type PracticeProgress} from '../theory/practiceProgress';

export const TUNING_PRESETS:Record<string,number[]>={Standard:[40,45,50,55,59,64],'Drop D':[38,45,50,55,59,64],DADGAD:[38,45,50,55,57,62],'Open G':[38,43,50,55,59,62],'Open D':[38,45,50,54,57,62],'Eb Standard':[39,44,49,54,58,63]};
export interface AppSettings {onboarded:boolean;instrument:'electric'|'acoustic'|'classical';level:'starting'|'comfortable'|'experienced';leftHanded:boolean;tuningName:string;customTuning:number[];capo:number;absoluteFrets:boolean;referenceA:number;keepAudio:boolean;tabZoom:0|1|2;practiceProgress:PracticeProgress}
export const DEFAULT_SETTINGS:AppSettings={onboarded:false,instrument:'electric',level:'starting',leftHanded:false,tuningName:'Standard',customTuning:[40,45,50,55,59,64],capo:0,absoluteFrets:false,referenceA:440,keepAudio:false,tabZoom:1,practiceProgress:normalizePracticeProgress(undefined)};
export function validSettings(input:unknown):AppSettings {
 const s=(input&&typeof input==='object'?input:{}) as Partial<AppSettings>;
 const range=(n:unknown,min:number,max:number,fallback:number)=>typeof n==='number'&&Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback;
 return {onboarded:s.onboarded===true,instrument:['electric','acoustic','classical'].includes(s.instrument||'')?s.instrument!:DEFAULT_SETTINGS.instrument,level:['starting','comfortable','experienced'].includes(s.level||'')?s.level!:DEFAULT_SETTINGS.level,leftHanded:s.leftHanded===true,tuningName:s.tuningName==='Custom'||Object.hasOwn(TUNING_PRESETS,s.tuningName||'')?s.tuningName!:'Standard',customTuning:Array.isArray(s.customTuning)&&s.customTuning.length===6&&s.customTuning.every(n=>Number.isInteger(n)&&n>=28&&n<=88)?[...s.customTuning]:[...DEFAULT_SETTINGS.customTuning],capo:Math.round(range(s.capo,0,12,0)),absoluteFrets:s.absoluteFrets===true,referenceA:range(s.referenceA,432,446,440),keepAudio:s.keepAudio===true,tabZoom:s.tabZoom===0||s.tabZoom===2?s.tabZoom:1,practiceProgress:normalizePracticeProgress(s.practiceProgress)};
}
export function openTuning(settings:AppSettings){return [...(TUNING_PRESETS[settings.tuningName]||settings.customTuning)]}
export function soundingTuning(settings:AppSettings){return openTuning(settings).map(n=>n+settings.capo)}
export const midiFrequency=(midi:number,referenceA=440)=>referenceA*2**((midi-69)/12);
export const midiLabel=(midi:number)=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][((midi%12)+12)%12]+(Math.floor(midi/12)-1);
export function parseNote(value:string):number|null {const m=/^([A-Ga-g])([#b♯♭]?)([0-7])$/.exec(value.trim());if(!m)return null;const pc:Record<string,number>={C:0,D:2,E:4,F:5,G:7,A:9,B:11};const pitch=(Number(m[3])+1)*12+pc[m[1].toUpperCase()]+(['#','♯'].includes(m[2])?1:['b','♭'].includes(m[2])?-1:0);return pitch>=28&&pitch<=88?pitch:null}

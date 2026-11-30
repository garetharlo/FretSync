import {renderJam} from './synth';
import type {Arrangement} from './arrange';

/** Renders a jam track away from the screen, so the page stays smooth while a long track is prepared. */
self.onmessage=({data}:MessageEvent<{id:number;arrangement:Arrangement;rate:number;referenceA:number}>)=>{
 const {countIn,loops}=renderJam(data.arrangement,data.rate,data.referenceA);
 (self as unknown as Worker).postMessage({id:data.id,countIn,loops},[countIn.buffer,loops.drums.buffer,loops.bass.buffer,loops.chords.buffer]);
};

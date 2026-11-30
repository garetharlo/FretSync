// Basic Pitch 1.0.1 uses 2-second windows minus one 256-sample hop,
// with 30 overlapping hops and half that overlap prefixed as silence.
export const WINDOW_SAMPLES=43844;
export const WINDOW_HOP=36164;
export const PREFIX_SAMPLES=3840;
export function audioWindow(samples:Float32Array,index:number):Float32Array {
 const start=index*WINDOW_HOP-PREFIX_SAMPLES;
 const from=Math.max(0,start),to=Math.min(samples.length,start+WINDOW_SAMPLES);
 const window=new Float32Array(WINDOW_SAMPLES);
 if(to>from)window.set(samples.subarray(from,to),from-start);
 return window;
}

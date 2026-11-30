export const MIN_LOOP = .25;
export function normalizeLoop(start:number,end:number,duration:number):[number,number] {
 const min=Math.min(MIN_LOOP,duration);
 let a=Math.max(0,Math.min(duration,Math.min(start,end)));
 let b=Math.max(0,Math.min(duration,Math.max(start,end)));
 if(b-a<min){b=Math.min(duration,a+min);a=Math.max(0,b-min)}
 return [a,b];
}
export function closestHandle(x:number,a:number,b:number,tolerance=12):'a'|'b'|null {
 const da=Math.abs(x-a),db=Math.abs(x-b);
 if(Math.min(da,db)>tolerance)return null;
 return da<=db?'a':'b';
}
export function loopViewport(a:number,b:number,duration:number):[number,number]{const margin=Math.max(.1,(b-a)*.12);return [Math.max(0,a-margin),Math.min(duration,b+margin)]}

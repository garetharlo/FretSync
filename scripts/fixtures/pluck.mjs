export function pluck(pitch,time){
 if(time<0||time>=.7)return 0;
 const frequency=440*2**((pitch-69)/12);
 let value=0;
 for(let harmonic=1;harmonic<=5;harmonic++)value+=Math.sin(2*Math.PI*frequency*harmonic*time)/harmonic**1.6;
 return value*.38*Math.min(1,time/.006)*Math.exp(-time*3.5);
}

// Writes the built-in example song: a short melody made up for FretSync, synthesised here (no recording, no samples)
// and its matching tab. Run: node scripts/generate-example.mjs
import {writeFileSync} from 'node:fs';
import {pluck} from './fixtures/pluck.mjs';
import {waveFile} from './fixtures/wave-file.mjs';

const BEAT=0.625; // 96 BPM
const LEAD_IN=0.5;
const OPEN=[64,59,55,50,45,40]; // string 1 (high e) first
// [beats, string, fret]; a null string is a rest.
const MELODY=[
 [1,2,5],[0.5,3,4],[0.5,3,7],[1,2,8],[1,1,2],
 [1.5,1,5],[0.5,2,5],[1,2,2],[0.5,3,7],[0.5,null],
 [0.5,3,4],[0.5,2,5],[0.5,1,2],[0.5,1,5],[1,1,7],[1,2,8],
 [0.5,3,7],[0.5,2,7],[1,2,2],[2,2,5]
];

let at=LEAD_IN;
const notes=[];
for(const [beats,string,fret] of MELODY){
 const length=beats*BEAT;
 if(string!==null)notes.push({start:+at.toFixed(4),duration:+Math.min(length*0.92,0.68).toFixed(4),midi:OPEN[string-1]+fret,string,fret});
 at+=length;
}
const duration=+(at+0.5).toFixed(2);

const wav=waveFile(duration,22050,time=>notes.reduce((sum,note)=>{
 const t=time-note.start;
 // The shared pluck rings for 0.7 s; the short fade at the end of each note avoids a click.
 return t<0||t>=note.duration?sum:sum+0.8*pluck(note.midi,t)*Math.min(1,(note.duration-t)/0.02);
},0));

const lines=notes.map(note=>' '+JSON.stringify(note)).join(',\n');
const head=JSON.stringify({format:'fretsync-notes',version:1,title:'FretSync example tune',source:'A short tune made up for FretSync and synthesised by a script',duration,tuning:OPEN});
writeFileSync('public/example-tune.wav',wav);
writeFileSync('public/example-tune.fretsync-notes.json',head.slice(0,-1)+',"notes":[\n'+lines+'\n]}\n');
console.log('Generated the example song: '+notes.length+' notes, '+duration+' seconds.');

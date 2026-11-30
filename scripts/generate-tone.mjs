import {writeFileSync} from 'node:fs';
import {pluck} from './fixtures/pluck.mjs';
import {waveFile} from './fixtures/wave-file.mjs';

const notes=[60,62,64,65,67,69,71,72];
const wav=waveFile(7.5,44100,time=>{
 const index=Math.floor(time/.85);
 return index<notes.length?pluck(notes[index],time-index*.85):0;
});
writeFileSync('public/test-plucks.wav',wav);
console.log('Generated public/test-plucks.wav: C major plucks, 7.5 seconds.');

import {cpSync,mkdirSync} from 'node:fs';
mkdirSync('dist/legal',{recursive:true});cpSync('public/legal','dist/legal',{recursive:true});

import {makeServiceWorker} from './offline-source.mjs';
import {readdirSync,readFileSync,writeFileSync,statSync} from 'node:fs';
import {Script} from 'node:vm';
import {join,relative} from 'node:path';
import {createHash} from 'node:crypto';
const root=join(process.cwd(),'dist');const files=[];
function scan(dir){for(const name of readdirSync(dir)){const path=join(dir,name);if(statSync(path).isDirectory())scan(path);else{
 const file=relative(root,path).replaceAll('\\','/');
 if(name!=='sw.js'&&!name.endsWith('.map'))files.push(file);
}}}
scan(root);
files.sort();
const hashes=Object.fromEntries(files.map(file=>[file,createHash('sha256').update(readFileSync(join(root,file))).digest('hex')]));
const version=createHash('sha256').update(JSON.stringify(hashes)).update(makeServiceWorker.toString()).digest('hex').slice(0,16);
const source=makeServiceWorker(files,version,hashes);
new Script(source,{filename:'sw.js'});
writeFileSync(join(root,'sw.js'),source);console.log(`Offline package: ${files.length} local files, version ${version}.`);

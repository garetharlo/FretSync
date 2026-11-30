import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root=process.cwd(),legal=path.join(root,'public/legal');
fs.mkdirSync(path.join(legal,'licenses'),{recursive:true});
const read=p=>fs.readFileSync(p,'utf8');
const json=p=>JSON.parse(read(p));
const appName=json(path.join(root,'src/content/brand.json')).name;
const hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const html=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug=s=>s.replace(/[^a-zA-Z0-9._-]/g,'_');
const lock=json(path.join(root,'package-lock.json'));
const graphStrings=[];
function strings(value){if(typeof value==='string')graphStrings.push(value);else if(Array.isArray(value))value.forEach(strings);else if(value&&typeof value==='object')Object.values(value).forEach(strings)}
const graphDir=path.join(root,'dist/legal');
let graphFiles=[];
if(fs.existsSync(graphDir)){graphFiles=fs.readdirSync(graphDir).filter(n=>/modules.*\.json$/.test(n));for(const name of graphFiles)strings(json(path.join(graphDir,name)))}
const graphNames=new Set();
for(const id of graphStrings){const normal=id.replaceAll('\\','/');const match=normal.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?(@[^/]+\/[^/]+|[^/]+)/);if(match)graphNames.add(match[1])}
const graphKnown=graphNames.size>0;
// The copied WASM backend is outside the JavaScript module graph.
const prebundled=['@tensorflow/tfjs-backend-wasm','@fontsource/barlow-condensed','@fontsource/inter','@fontsource/jetbrains-mono'];
prebundled.forEach(n=>graphNames.add(n));
// Inside the Android app, not in the JavaScript graph.
graphNames.add('@capacitor/android');
// The build tools put small runtime helpers of their own into the bundle.
for(const tool of ['vite','rolldown'])if(graphStrings.some(id=>id.startsWith(`virtual:${tool}/`)))graphNames.add(tool);
const packages=[];
for(const [location,entry] of Object.entries(lock.packages||{})){
 if(!location)continue;const manifest=path.join(root,location,'package.json');if(!fs.existsSync(manifest))continue;
 const pkg=json(manifest),id=`${pkg.name}@${pkg.version}`;
 if(packages.some(p=>p.id===id))continue;
 const licence=typeof pkg.license==='string'?pkg.license:pkg.license?.type||'UNKNOWN';
 const typeOnly=pkg.name.startsWith('@types/')||pkg.name==='@webgpu/types'||pkg.name==='undici-types';
 const shipped=graphKnown?graphNames.has(pkg.name):!entry.dev&&!typeOnly&&pkg.name!=='soundtouchjs';
 const legalFiles=fs.readdirSync(path.dirname(manifest)).filter(n=>/^(licen[cs]e|copying|notice)([._-]|$)/i.test(n)&&fs.statSync(path.join(path.dirname(manifest),n)).isFile());
 const references=[];
 if(shipped){
  // Served copies end in .txt so a browser or the Android web view shows them as text.
  for(const name of legalFiles){const dest=`licenses/${slug(id)}-${name}${name.endsWith('.txt')?'':'.txt'}`;fs.copyFileSync(path.join(path.dirname(manifest),name),path.join(legal,dest));references.push(dest)}
  if(pkg.name.startsWith('@tensorflow/')&&!references.length)references.push(pkg.name==='@tensorflow/tfjs-layers'?'licenses/TensorFlow-Layers-3.21.0.txt':'licenses/TensorFlow-3.21.0-Apache-2.0.txt');
  if(pkg.name==='tr46'&&!references.length)references.push('licenses/tr46-upstream-MIT.txt');
  // alphaTab's header names the Bravura glyph; its OFL text sits beside the (unshipped) font.
  if(pkg.name==='@coderline/alphatab'){const dest=`licenses/${slug(id)}-Bravura-OFL.txt`;fs.copyFileSync(path.join(path.dirname(manifest),'dist/font/Bravura-OFL.txt'),path.join(legal,dest));references.push(dest)}
  if(pkg.name==='seedrandom'&&!references.length){const source=read(path.join(path.dirname(manifest),'seedrandom.js'));const notice=source.match(/^\/\*[\s\S]*?\*\//)?.[0];if(notice){const dest=`licenses/${slug(id)}-source-header.txt`;fs.writeFileSync(path.join(legal,dest),notice+'\n');references.push(dest)}}
 }
 packages.push({id,name:pkg.name,version:pkg.version,license:licence,shipped,installedAsDevelopment:!!entry.dev,typeOnly,location,legalFiles:references,homepage:pkg.homepage||pkg.repository?.url||''});
}
packages.sort((a,b)=>a.name.localeCompare(b.name)||a.version.localeCompare(b.version));
const shipped=packages.filter(p=>p.shipped),installedOnly=packages.filter(p=>!p.shipped);
const unknown=shipped.filter(p=>p.license==='UNKNOWN'||!p.legalFiles.length);
const modelFiles=['model/model.json','model/group1-shard1of1.bin'];
for(const file of modelFiles){const packaged=path.join(root,'node_modules/@spotify/basic-pitch',file);const served=path.join(root,'public',file);if(hash(packaged)!==hash(served))throw new Error(`Model provenance changed: ${file}; refresh the audit before release`)}
const iconFiles=fs.existsSync(path.join(root,'public/icons'))?fs.readdirSync(path.join(root,'public/icons')).filter(n=>/\.(png|svg)$/i.test(n)).map(n=>`icons/${n}`):[];
const fontFiles=fs.existsSync(path.join(root,'public/fonts'))?fs.readdirSync(path.join(root,'public/fonts')).filter(n=>/\.woff2$/i.test(n)).sort().map(n=>`fonts/${n}`):[];
const assets=[...iconFiles,...fontFiles,...modelFiles,'wasm/tfjs-backend-wasm.wasm','wasm/tfjs-backend-wasm-simd.wasm','wasm/tfjs-backend-wasm-threaded-simd.wasm','test-plucks.wav','example-tune.wav','example-tune.fretsync-notes.json'].filter(f=>fs.existsSync(path.join(root,'public',f))).map(file=>({file,sha256:hash(path.join(root,'public',file)),bytes:fs.statSync(path.join(root,'public',file)).size}));
// ".tgz", not ".tar.gz": the Android build unpacks ".gz" assets and renames them, which broke this link in the app.
const sourceArchive='sources/soundtouchjs-v2.1.1-covered-source.tgz';
if(!fs.existsSync(path.join(legal,sourceArchive)))throw new Error('MPL covered-source archive is missing');
const native=[
 ['XNNPACK','5e8033a72a8d0f1c2b1f06e29137cc697c6b661d','BSD-3-Clause','XNNPACK.txt','google/XNNPACK'],
 ['FP16','3c54eacb74f6f5e39077300c5564156c424d77ba','MIT','FP16.txt','Maratyszcza/FP16'],
 ['FXdiv','b408327ac2a15ec3e43352421954f5b1967701d1','MIT','FXdiv.txt','Maratyszcza/FXdiv'],
 ['pthreadpool','545ebe9f225aec6dca49109516fac02e973a3de2','BSD-2-Clause','pthreadpool.txt','Maratyszcza/pthreadpool'],
 ['cpuinfo','ed8b86a253800bafdb7b25c5c399f91bff9cb1f3','BSD-2-Clause','cpuinfo.txt','pytorch/cpuinfo'],
 ['clog (cpuinfo source)','d5e37adf1406cf899d7d9ec1d317c47506ccb970','BSD-2-Clause','clog.txt','pytorch/cpuinfo'],
 ['psimd','072586a71b55b7f8c584153d223e95687148a900','MIT','psimd.txt','Maratyszcza/psimd'],
 ['Emscripten runtime','3.1.23','MIT OR NCSA','Emscripten.txt','emscripten-core/emscripten'],
 ['musl C runtime (vendored in Emscripten)','3.1.23','MIT','musl-COPYRIGHT.txt','emscripten-core/emscripten'],
].map(([name,revision,license,file,repository])=>({name,revision,license,notice:`licenses/${file}`,source:`https://github.com/${repository}/tree/${revision}`}));
fs.copyFileSync(path.join(root,'LICENSE'),path.join(legal,'licenses/FretSync-MIT.txt'));
const provenance=json(path.join(legal,'sources/soundtouchjs-source-provenance.json'));
const alpha=shipped.find(p=>p.name==='@coderline/alphatab');
const alphaRepository=json(path.join(root,alpha.location,'package.json')).repository.url.replace(/^git\+/,'').replace(/\.git$/,'');
const alphaSource={version:alpha.version,repository:alphaRepository,tag:`${alphaRepository}/tree/v${alpha.version}`,npmPackage:lock.packages[alpha.location].resolved};
const alphaNotice=end=>alpha.legalFiles.find(f=>f.endsWith(end));
const families={'barlow-condensed':'Barlow Condensed',inter:'Inter','jetbrains-mono':'JetBrains Mono'};
const fonts=shipped.filter(p=>p.name.startsWith('@fontsource/')).map(p=>{const copyright=read(path.join(root,p.location,'LICENSE')).match(/Copyright \d{4}[^\n]*?\(https?:[^)]*\)/)?.[0];
 if(!copyright)throw new Error(`No copyright line in ${p.id}`);
 return {family:families[p.name.split('/')[1]],copyright,notice:p.legalFiles[0]}});
const android=json(path.join(legal,'evidence/android-libraries.json'));
const androidKnown=android.libraries.filter(l=>l.license),androidOpen=android.libraries.filter(l=>!l.license);
const androidText='licenses/Android-libraries-Apache-2.0.txt';
const iconTools=fs.existsSync(path.join(legal,'evidence/icon-generator-tools.json'))?json(path.join(legal,'evidence/icon-generator-tools.json')):null;
const inventory={iconGeneratorTools:iconTools,schemaVersion:1,appVersion:json(path.join(root,'package.json')).version,scope:graphKnown?'Built main and worker module graphs plus copied WASM components':'Conservative runtime closure: rebuild with module graph reports and rerun before release',moduleGraphReports:graphFiles,packages,embeddedNativeBuildDependencies:native,assets,mplCoveredSource:{file:sourceArchive,sha256:hash(path.join(legal,sourceArchive))},alphaTabSource:alphaSource,androidLibraries:android,unresolved:unknown.map(p=>`${p.id}: licence text or identifier missing`)};
fs.writeFileSync(path.join(legal,'inventory.json'),JSON.stringify(inventory,null,2)+'\n');
const row=p=>`| ${p.id} | ${p.license} | ${p.legalFiles.length?p.legalFiles.map(f=>`[notice](public/legal/${f})`).join(', '):'Installed metadata only; not served'} |`;
const table=items=>'| Component | Licence | Shipped notice |\n| --- | --- | --- |\n'+items.map(row).join('\n');
const modelHashes=assets.filter(a=>a.file.startsWith('model/')).map(a=>`- \`${a.file}\`: SHA-256 \`${a.sha256}\``).join('\n');
const text=`# FretSync licence inventory

FretSync's own code and documentation are under the [MIT licence](LICENSE). The parts listed here belong to others and keep their own licences; the MIT licence does not replace them.

This records the packages and assets in this checkout. It is a record, not a legal opinion. Keep these notices and the source links with every copy of the app. Re-run \`node scripts/license-audit.mjs\` after a production build or dependency change.

## Scope and limits

${inventory.scope}. ${graphKnown?'The final build reports were inspected; absent packages are installed-only, even when npm labels them production dependencies.':'No usable final build module graph was present when this file was generated. The shipped table is intentionally conservative until the build reports are available.'} WASM native dependencies are listed separately because the JavaScript graph does not describe what is inside the binaries. Type declaration packages are not browser code.

${unknown.length?'**Unresolved licence text evidence:** '+unknown.map(p=>p.id).join(', '):'All listed shipped npm packages have a licence identifier and a retained local notice or authoritative licence text.'}

**Model weights.** The exact weights are included in Spotify's published Apache-2.0 npm package and repository under its root licence; no separate weights licence or restrictive model-specific terms were found. That is evidence for Apache-2.0 applying to the model, not a separate grant for the weights. It is not a warranty about the training data, output rights, patents, or third-party claims. Do not describe this audit as independently clearing those issues.

## Shipped libraries

\`@capacitor/android\` is in the Android app only. \`vite\` and \`rolldown\` are build tools, listed because the built app contains small helpers of theirs.

${table(shipped)}

## Model code and weights, recorded separately

| Item | Provenance and declared licence |
| --- | --- |
| Basic Pitch TypeScript inference/note-conversion code | \`@spotify/basic-pitch@1.0.1\`, Apache-2.0, Copyright 2022 Spotify AB; package licence retained. |
| Basic Pitch model graph, \`public/model/model.json\` | Byte-identical to the model inside that npm package; covered by the package's Apache-2.0 licence, no separate graph licence found. |
| Basic Pitch trained weights, \`public/model/group1-shard1of1.bin\` | Byte-identical to that npm package; covered by the package's Apache-2.0 licence, no separate weights licence found. |

${modelHashes}

Primary evidence: [Spotify TypeScript package manifest, including model distribution](https://github.com/spotify/basic-pitch-ts/blob/main/package.json), [Spotify repository licence](https://github.com/spotify/basic-pitch-ts/blob/main/LICENSE), [Spotify model repository licence](https://github.com/spotify/basic-pitch/blob/main/LICENSE). The local hashes pin what is shipped; moving \`main\` pages are supporting upstream evidence, not a substitute for the installed version's licence.

## Embedded native code in TensorFlow WASM

The TensorFlow 3.21.0 [WORKSPACE](https://github.com/tensorflow/tfjs/blob/tfjs-v3.21.0/WORKSPACE) pins the following runtime/build components. The matching WASM build references XNNPACK. Their licences are included conservatively even where a particular wasm binary configuration may not retain every component. Compiler tools used only to create the binary are not thereby part of FretSync, but runtime support code can be. This is source-build evidence; the audit does not claim a reproducible rebuild or byte-level symbol attribution of Google's precompiled npm binaries.

| Component | Pinned revision | Licence | Local notice |
| --- | --- | --- | --- |
${native.map(n=>`| [${n.name}](${n.source}) | \`${n.revision}\` | ${n.license} | [notice](public/legal/${n.notice}) |`).join('\n')}

TensorFlow's Apache licence and the Layers package's combined Apache/MIT copyright notice are retained in \`public/legal/licenses\`. Preserve all applicable native notices with the served WASM files. If replacing these binaries with another release, review its native dependency pins again.

## MPL-2.0 parts and where to get their source

Two shipped libraries are under the Mozilla Public License 2.0 ([text](public/legal/licenses/MPL-2.0.txt)). Neither is modified here. MPL applies to their own files, including the minified copies in the built app; changes to those files must be shared under MPL.

**SoundTouchJS** (\`@soundtouchjs/core@2.1.1\`, slows songs down without changing pitch):

- Upstream source: <${provenance.upstream}> ([release source download](${provenance.upstreamArchive}))
- Source copy shipped with the app: [soundtouchjs-v2.1.1-covered-source.tgz](public/legal/${sourceArchive}), with its [provenance record](public/legal/sources/soundtouchjs-source-provenance.json). It keeps the upstream package sources, notices and build files, without the demonstration application and media.

**alphaTab** (\`@coderline/alphatab@${alphaSource.version}\`, reads Guitar Pro files):

- Source code: <${alphaSource.repository}> (version ${alphaSource.version}: <${alphaSource.tag}>)
- The npm package as installed (built JavaScript): <${alphaSource.npmPackage}>
- Its [licence](public/legal/${alphaNotice('LICENSE.txt')}) and [header](public/legal/${alphaNotice('header.txt')}), which names the libraries built into it: TinySoundFont and SFZero (MIT) and the Bravura note glyph ([SIL OFL 1.1](public/legal/${alphaNotice('Bravura-OFL.txt')})). The package has no separate MIT text for the first two.
- FretSync only reads tab files with alphaTab and draws no scores with it. alphaTab requires its on-screen attribution wherever it draws them.

## Android app

The Android app also contains \`@capacitor/android\` (listed above) and the libraries below, as resolved by the Android build. The \`android/\` project was started from Capacitor's project template. [Apache-2.0 text](public/legal/${androidText}), copied from inside one of the libraries; no NOTICE file was found inside any of them. [Record](public/legal/evidence/android-libraries.json).

| Library | Licence | Read from |
| --- | --- | --- |
${androidKnown.map(l=>`| ${l.coordinate} | ${l.license} | ${l.basis} |`).join('\n')}

**Licence not established** (no POM or licence file for these was found on the build machine; check before publishing an APK): ${androidOpen.map(l=>l.coordinate).join(', ')}.

## Line-up maths credit

The line-up code in \`src/lineup/\` is FretSync's own TypeScript, written to compute the constant-Q transform the way [librosa](https://github.com/librosa/librosa) does, so that the numbers match. Thank you to the librosa authors. The librosa library is not shipped, and its licence text is not copied here.

## Other permissive conditions

Apache-2.0 components require the licence, applicable attribution/NOTICE information and identification of changed upstream files; no upstream trademark endorsement is granted. MIT/ISC/BSD/NCSA components require their applicable copyright, permission and warranty/disclaimer text; BSD variants also include their stated attribution/non-endorsement clauses. The retained component-specific texts control. TensorFlow Layers lists both Apache-2.0 and MIT, so both are retained rather than treating them as an either/or choice.

FretSync's worker adapter changes how TensorFlow's platform timer is used at runtime; installed TensorFlow source files are not patched. The model files and WASM binaries are copied unchanged from their npm packages. These facts must be revisited if vendor sources or assets are changed.

## Fonts, icons, pictures and sounds

Fonts are bundled with the app (Latin subset, weights 500, 600 and 700, from the @fontsource npm packages); nothing is fetched from a font service. They are under the SIL Open Font License 1.1, which allows bundling if the copyright notice and licence travel with them.

| Font | Copyright | Licence |
| --- | --- | --- |
${fonts.map(f=>`| ${f.family} | ${f.copyright} | [SIL OFL 1.1](public/legal/${f.notice}) |`).join('\n')}

| Item | Origin |
| --- | --- |
| App icons (web and Android launcher) | Drawn by \`scripts/generate-icons.py\`; no third-party icon pack |
| Android splash picture | Made for FretSync: the app's name on a dark background |
| Example tune (\`example-tune.wav\` and its tab) | A short melody made up for FretSync and synthesised by \`scripts/generate-example.mjs\`; no recording or samples |
| \`test-plucks.wav\` | Generated by \`scripts/generate-tone.mjs\` |
| Tuner tones, metronome clicks, guitar and band sounds | Synthesised by FretSync's code; no samples |
| Your own recordings and tab files | Stay on your device and are not part of the app. FretSync grants no rights to them |


## Installed only, not shipped

This includes test/build tools, type declarations and unused/tree-shaken runtime dependencies. Licences governing a tool do not automatically license its generated output under the same terms. If the tool's own code is later redistributed, follow its licence separately. In particular, MPL-licensed Lightning CSS is a build tool here, not the active sound processor.

${table(installedOnly)}

The PWA icon generator also uses Python and Pillow as development tools, not shipped browser libraries. For these generated icons, the recorded tools were Python ${iconTools?.python.version||'not recorded'} (${iconTools?.python.license||'not recorded'}) and Pillow ${iconTools?.pillow.version||'not recorded'} (${iconTools?.pillow.license||'not recorded'}). Their code is not embedded in the original PNG/SVG output. [Python licence](https://docs.python.org/3.12/license.html), [Pillow licence](https://github.com/python-pillow/Pillow/blob/12.1.1/LICENSE), [local tool evidence](public/legal/evidence/icon-generator-tools.json). Update this evidence if icons are regenerated with different tools.

## Distribution files and reproducibility

- \`public/legal/index.html\`: the notices page opened from the app's Privacy screen.
- \`public/legal/inventory.json\`: package versions, classification, asset hashes, source archive hash and native-build evidence.
- \`public/legal/licenses/\`: licence texts and package notices.
- \`public/legal/sources/\`: the SoundTouchJS source copy and its provenance.
- \`public/legal/evidence/\`: TensorFlow native-build and Android library records.

A new dependency, vendor change, sample, font, model or icon needs a new look at this list.
`;
fs.writeFileSync(path.join(root,'LICENSES.md'),text.replaceAll('FretSync',appName));
const a=(href,text)=>`<a href="${html(href)}">${html(text)}</a>`;
const noticeName=f=>f.endsWith('Bravura-OFL.txt')?'Bravura glyph licence':f.endsWith('header.txt')&&f.includes('alphatab')?'header':'licence / notice';
const links=shipped.map(p=>`<li><strong>${html(p.id)}</strong> — ${html(p.license)}: ${p.legalFiles.map(f=>a(f,noticeName(f))).join(' · ')}</li>`).join('\n');
const legalPage=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Licences and notices</title><style>body{font:1rem/1.6 system-ui,sans-serif;background:#DCE5D8;color:#1C2326;max-width:70rem;margin:auto;padding:1.25rem}a{color:#1C2326;text-decoration:underline}li{margin:.7rem 0}li,p,a,code{overflow-wrap:anywhere}</style><main><h1>Licences and notices</h1><p>FretSync's own code is under the ${a('licenses/FretSync-MIT.txt','MIT licence')}, copyright FretSync contributors. The parts below belong to others and keep their own licences.</p>
<h2>Source code of the MPL-2.0 parts</h2><p>These are under the ${a('licenses/MPL-2.0.txt','Mozilla Public License 2.0')} and are not modified. Web addresses need an internet connection.</p>
<h3>SoundTouchJS 2.1.1</h3><ul><li>${a(provenance.upstream,provenance.upstream)}</li><li>${a(provenance.upstreamArchive,'Download the 2.1.1 release source')}</li><li><a href="${sourceArchive}" download>Source copy shipped with this app</a> (${Math.ceil(fs.statSync(path.join(legal,sourceArchive)).size/1024)} KiB, to save from a web browser) · ${a('sources/soundtouchjs-source-provenance.json','provenance')}</li></ul>
<h3>alphaTab ${html(alphaSource.version)}</h3><ul><li>${a(alphaSource.repository,alphaSource.repository)}</li><li>${a(alphaSource.tag,'Source for version '+alphaSource.version)}</li><li>${a(alphaSource.npmPackage,'The npm package as installed (built JavaScript)')}</li></ul>
<h2>Shipped components</h2><p>@capacitor/android is in the Android app only. vite and rolldown are listed for the small helpers they put into the app.</p><ul>${links}</ul>
<h2>Model graph and trained weights</h2><p>Basic Pitch model files are copied unchanged from Spotify's Apache-2.0 package <code>@spotify/basic-pitch@1.0.1</code>. Copyright 2022 Spotify AB. See ${a(shipped.find(p=>p.name==='@spotify/basic-pitch').legalFiles[0],'its licence')}. No separate licence for the weights was found.</p>
<h2>WASM native component notices</h2><ul>${native.map(n=>`<li>${html(n.name)} — ${html(n.license)}: ${a(n.notice,'notice')}</li>`).join('')}</ul>
<h2>Android libraries</h2><p>In the Android app only. Apache-2.0 (${a(androidText,'licence text')}):</p><ul>${androidKnown.map(l=>`<li><code>${html(l.coordinate)}</code></li>`).join('')}</ul><p>Licence not established on the build machine:</p><ul>${androidOpen.map(l=>`<li><code>${html(l.coordinate)}</code></li>`).join('')}</ul>
<h2>Fonts</h2><ul>${fonts.map(f=>`<li><strong>${html(f.family)}</strong> — ${html(f.copyright)}. ${a(f.notice,'SIL Open Font License 1.1')}</li>`).join('')}</ul>
<h2>Line-up maths</h2><p>The line-up code is FretSync's own and computes the constant-Q transform the way librosa does. Thank you to the librosa authors; librosa itself is not shipped.</p>
<h2>Sounds and pictures</h2><p>The example tune, test sound, icons and splash picture were made for FretSync. No commercial songs or sample packs are included.</p><p>${a('inventory.json','Exact component and asset inventory')}</p></main></html>`;
fs.writeFileSync(path.join(legal,'index.html'),legalPage.replaceAll('FretSync',html(appName)));
console.log(`Licence inventory: ${shipped.length} shipped npm packages, ${installedOnly.length} installed-only packages, ${native.length} native build components; graph=${graphKnown}; unresolved=${unknown.length}`);
if(unknown.length)process.exitCode=1;

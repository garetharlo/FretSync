# FretSync licence inventory

FretSync's own code and documentation are under the [MIT licence](LICENSE). The parts listed here belong to others and keep their own licences; the MIT licence does not replace them.

This records the packages and assets in this checkout. It is a record, not a legal opinion. Keep these notices and the source links with every copy of the app. Re-run `node scripts/license-audit.mjs` after a production build or dependency change.

## Scope and limits

Built main and worker module graphs plus copied WASM components. The final build reports were inspected; absent packages are installed-only, even when npm labels them production dependencies. WASM native dependencies are listed separately because the JavaScript graph does not describe what is inside the binaries. Type declaration packages are not browser code.

All listed shipped npm packages have a licence identifier and a retained local notice or authoritative licence text.

**Model weights.** The exact weights are included in Spotify's published Apache-2.0 npm package and repository under its root licence; no separate weights licence or restrictive model-specific terms were found. That is evidence for Apache-2.0 applying to the model, not a separate grant for the weights. It is not a warranty about the training data, output rights, patents, or third-party claims. Do not describe this audit as independently clearing those issues.

## Shipped libraries

`@capacitor/android` is in the Android app only. `vite` and `rolldown` are build tools, listed because the built app contains small helpers of theirs.

| Component | Licence | Shipped notice |
| --- | --- | --- |
| @capacitor/android@8.6.2 | MIT | [notice](public/legal/licenses/_capacitor_android_8.6.2-LICENSE.txt) |
| @capacitor/core@8.6.2 | MIT | [notice](public/legal/licenses/_capacitor_core_8.6.2-LICENSE.txt) |
| @coderline/alphatab@1.9.0 | MPL-2.0 | [notice](public/legal/licenses/_coderline_alphatab_1.9.0-LICENSE.txt), [notice](public/legal/licenses/_coderline_alphatab_1.9.0-LICENSE.header.txt), [notice](public/legal/licenses/_coderline_alphatab_1.9.0-Bravura-OFL.txt) |
| @fontsource/barlow-condensed@5.3.0 | OFL-1.1 | [notice](public/legal/licenses/_fontsource_barlow-condensed_5.3.0-LICENSE.txt) |
| @fontsource/inter@5.3.0 | OFL-1.1 | [notice](public/legal/licenses/_fontsource_inter_5.3.0-LICENSE.txt) |
| @fontsource/jetbrains-mono@5.3.0 | OFL-1.1 | [notice](public/legal/licenses/_fontsource_jetbrains-mono_5.3.0-LICENSE.txt) |
| @soundtouchjs/core@2.1.1 | MPL-2.0 | [notice](public/legal/licenses/_soundtouchjs_core_2.1.1-LICENSE.txt) |
| @spotify/basic-pitch@1.0.1 | Apache-2.0 | [notice](public/legal/licenses/_spotify_basic-pitch_1.0.1-LICENSE.txt) |
| @tensorflow/tfjs@3.21.0 | Apache-2.0 | [notice](public/legal/licenses/TensorFlow-3.21.0-Apache-2.0.txt) |
| @tensorflow/tfjs-backend-cpu@3.21.0 | Apache-2.0 | [notice](public/legal/licenses/TensorFlow-3.21.0-Apache-2.0.txt) |
| @tensorflow/tfjs-backend-wasm@3.21.0 | Apache-2.0 | [notice](public/legal/licenses/TensorFlow-3.21.0-Apache-2.0.txt) |
| @tensorflow/tfjs-backend-webgl@3.21.0 | Apache-2.0 | [notice](public/legal/licenses/TensorFlow-3.21.0-Apache-2.0.txt) |
| @tensorflow/tfjs-converter@3.21.0 | Apache-2.0 | [notice](public/legal/licenses/TensorFlow-3.21.0-Apache-2.0.txt) |
| @tensorflow/tfjs-core@3.21.0 | Apache-2.0 | [notice](public/legal/licenses/TensorFlow-3.21.0-Apache-2.0.txt) |
| @tensorflow/tfjs-data@3.21.0 | Apache-2.0 | [notice](public/legal/licenses/TensorFlow-3.21.0-Apache-2.0.txt) |
| @tensorflow/tfjs-layers@3.21.0 | Apache-2.0 AND MIT | [notice](public/legal/licenses/TensorFlow-Layers-3.21.0.txt) |
| @tonejs/midi@2.0.28 | MIT | [notice](public/legal/licenses/_tonejs_midi_2.0.28-LICENSE.md.txt) |
| array-flatten@3.0.0 | MIT | [notice](public/legal/licenses/array-flatten_3.0.0-LICENSE.txt) |
| long@4.0.0 | Apache-2.0 | [notice](public/legal/licenses/long_4.0.0-LICENSE.txt) |
| midi-file@1.2.4 | MIT | [notice](public/legal/licenses/midi-file_1.2.4-LICENSE.md.txt) |
| rolldown@1.2.19 | MIT | [notice](public/legal/licenses/rolldown_1.2.19-LICENSE.txt) |
| seedrandom@3.0.5 | MIT | [notice](public/legal/licenses/seedrandom_3.0.5-source-header.txt) |
| vite@8.3.8 | MIT | [notice](public/legal/licenses/vite_8.3.8-LICENSE.md.txt) |

## Model code and weights, recorded separately

| Item | Provenance and declared licence |
| --- | --- |
| Basic Pitch TypeScript inference/note-conversion code | `@spotify/basic-pitch@1.0.1`, Apache-2.0, Copyright 2022 Spotify AB; package licence retained. |
| Basic Pitch model graph, `public/model/model.json` | Byte-identical to the model inside that npm package; covered by the package's Apache-2.0 licence, no separate graph licence found. |
| Basic Pitch trained weights, `public/model/group1-shard1of1.bin` | Byte-identical to that npm package; covered by the package's Apache-2.0 licence, no separate weights licence found. |

- `model/model.json`: SHA-256 `1ed1aaee3409ec1dc098c8b01f430c0911f6fe9412e7af8086750f9e8f302f68`
- `model/group1-shard1of1.bin`: SHA-256 `b142a95737a52e1e412d5f92e73d8bb80dfe8d04941acc0702f11f4524fb377c`

Primary evidence: [Spotify TypeScript package manifest, including model distribution](https://github.com/spotify/basic-pitch-ts/blob/main/package.json), [Spotify repository licence](https://github.com/spotify/basic-pitch-ts/blob/main/LICENSE), [Spotify model repository licence](https://github.com/spotify/basic-pitch/blob/main/LICENSE). The local hashes pin what is shipped; moving `main` pages are supporting upstream evidence, not a substitute for the installed version's licence.

## Embedded native code in TensorFlow WASM

The TensorFlow 3.21.0 [WORKSPACE](https://github.com/tensorflow/tfjs/blob/tfjs-v3.21.0/WORKSPACE) pins the following runtime/build components. The matching WASM build references XNNPACK. Their licences are included conservatively even where a particular wasm binary configuration may not retain every component. Compiler tools used only to create the binary are not thereby part of FretSync, but runtime support code can be. This is source-build evidence; the audit does not claim a reproducible rebuild or byte-level symbol attribution of Google's precompiled npm binaries.

| Component | Pinned revision | Licence | Local notice |
| --- | --- | --- | --- |
| [XNNPACK](https://github.com/google/XNNPACK/tree/5e8033a72a8d0f1c2b1f06e29137cc697c6b661d) | `5e8033a72a8d0f1c2b1f06e29137cc697c6b661d` | BSD-3-Clause | [notice](public/legal/licenses/XNNPACK.txt) |
| [FP16](https://github.com/Maratyszcza/FP16/tree/3c54eacb74f6f5e39077300c5564156c424d77ba) | `3c54eacb74f6f5e39077300c5564156c424d77ba` | MIT | [notice](public/legal/licenses/FP16.txt) |
| [FXdiv](https://github.com/Maratyszcza/FXdiv/tree/b408327ac2a15ec3e43352421954f5b1967701d1) | `b408327ac2a15ec3e43352421954f5b1967701d1` | MIT | [notice](public/legal/licenses/FXdiv.txt) |
| [pthreadpool](https://github.com/Maratyszcza/pthreadpool/tree/545ebe9f225aec6dca49109516fac02e973a3de2) | `545ebe9f225aec6dca49109516fac02e973a3de2` | BSD-2-Clause | [notice](public/legal/licenses/pthreadpool.txt) |
| [cpuinfo](https://github.com/pytorch/cpuinfo/tree/ed8b86a253800bafdb7b25c5c399f91bff9cb1f3) | `ed8b86a253800bafdb7b25c5c399f91bff9cb1f3` | BSD-2-Clause | [notice](public/legal/licenses/cpuinfo.txt) |
| [clog (cpuinfo source)](https://github.com/pytorch/cpuinfo/tree/d5e37adf1406cf899d7d9ec1d317c47506ccb970) | `d5e37adf1406cf899d7d9ec1d317c47506ccb970` | BSD-2-Clause | [notice](public/legal/licenses/clog.txt) |
| [psimd](https://github.com/Maratyszcza/psimd/tree/072586a71b55b7f8c584153d223e95687148a900) | `072586a71b55b7f8c584153d223e95687148a900` | MIT | [notice](public/legal/licenses/psimd.txt) |
| [Emscripten runtime](https://github.com/emscripten-core/emscripten/tree/3.1.23) | `3.1.23` | MIT OR NCSA | [notice](public/legal/licenses/Emscripten.txt) |
| [musl C runtime (vendored in Emscripten)](https://github.com/emscripten-core/emscripten/tree/3.1.23) | `3.1.23` | MIT | [notice](public/legal/licenses/musl-COPYRIGHT.txt) |

TensorFlow's Apache licence and the Layers package's combined Apache/MIT copyright notice are retained in `public/legal/licenses`. Preserve all applicable native notices with the served WASM files. If replacing these binaries with another release, review its native dependency pins again.

## MPL-2.0 parts and where to get their source

Two shipped libraries are under the Mozilla Public License 2.0 ([text](public/legal/licenses/MPL-2.0.txt)). Neither is modified here. MPL applies to their own files, including the minified copies in the built app; changes to those files must be shared under MPL.

**SoundTouchJS** (`@soundtouchjs/core@2.1.1`, slows songs down without changing pitch):

- Upstream source: <https://github.com/cutterbl/SoundTouchJS/tree/v2.1.1> ([release source download](https://codeload.github.com/cutterbl/SoundTouchJS/tar.gz/refs/tags/v2.1.1))
- Source copy shipped with the app: [soundtouchjs-v2.1.1-covered-source.tgz](public/legal/sources/soundtouchjs-v2.1.1-covered-source.tgz), with its [provenance record](public/legal/sources/soundtouchjs-source-provenance.json). It keeps the upstream package sources, notices and build files, without the demonstration application and media.

**alphaTab** (`@coderline/alphatab@1.9.0`, reads Guitar Pro files):

- Source code: <https://github.com/CoderLine/alphaTab> (version 1.9.0: <https://github.com/CoderLine/alphaTab/tree/v1.9.0>)
- The npm package as installed (built JavaScript): <https://registry.npmjs.org/@coderline/alphatab/-/alphatab-1.9.0.tgz>
- Its [licence](public/legal/licenses/_coderline_alphatab_1.9.0-LICENSE.txt) and [header](public/legal/licenses/_coderline_alphatab_1.9.0-LICENSE.header.txt), which names the libraries built into it: TinySoundFont and SFZero (MIT) and the Bravura note glyph ([SIL OFL 1.1](public/legal/licenses/_coderline_alphatab_1.9.0-Bravura-OFL.txt)). The package has no separate MIT text for the first two.
- FretSync only reads tab files with alphaTab and draws no scores with it. alphaTab requires its on-screen attribution wherever it draws them.

## Android app

The Android app also contains `@capacitor/android` (listed above) and the libraries below, as resolved by the Android build. The `android/` project was started from Capacitor's project template. [Apache-2.0 text](public/legal/licenses/Android-libraries-Apache-2.0.txt), copied from inside one of the libraries; no NOTICE file was found inside any of them. [Record](public/legal/evidence/android-libraries.json).

| Library | Licence | Read from |
| --- | --- | --- |
| androidx.appcompat:appcompat:1.7.1 | Apache-2.0 | Maven POM |
| androidx.activity:activity:1.11.0 | Apache-2.0 | LICENSE.txt inside the library |
| androidx.annotation:annotation-jvm:1.8.1 | Apache-2.0 | Maven POM |
| androidx.core:core-ktx:1.17.0 | Apache-2.0 | Maven POM and LICENSE.txt inside the library |
| androidx.core:core:1.17.0 | Apache-2.0 | Maven POM and LICENSE.txt inside the library |
| androidx.annotation:annotation-experimental:1.4.1 | Apache-2.0 | Maven POM |
| androidx.collection:collection-jvm:1.4.2 | Apache-2.0 | Maven POM |
| androidx.core:core-viewtree:1.0.0 | Apache-2.0 | LICENSE.txt inside the library |
| androidx.lifecycle:lifecycle-common:2.6.2 | Apache-2.0 | Maven POM |
| org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1 | Apache-2.0 | Maven POM |
| org.jetbrains.kotlinx:kotlinx-coroutines-core-jvm:1.8.1 | Apache-2.0 | Maven POM |
| androidx.lifecycle:lifecycle-livedata-core:2.6.2 | Apache-2.0 | Maven POM |
| androidx.lifecycle:lifecycle-livedata:2.6.2 | Apache-2.0 | Maven POM |
| androidx.lifecycle:lifecycle-process:2.6.2 | Apache-2.0 | Maven POM |
| androidx.lifecycle:lifecycle-runtime:2.6.2 | Apache-2.0 | Maven POM |
| androidx.profileinstaller:profileinstaller:1.4.0 | Apache-2.0 | LICENSE.txt inside the library |
| androidx.lifecycle:lifecycle-viewmodel:2.6.2 | Apache-2.0 | Maven POM |
| androidx.lifecycle:lifecycle-viewmodel-savedstate:2.6.2 | Apache-2.0 | Maven POM |
| androidx.appcompat:appcompat-resources:1.7.1 | Apache-2.0 | Maven POM |
| androidx.vectordrawable:vectordrawable:1.1.0 | Apache-2.0 | Maven POM |
| androidx.vectordrawable:vectordrawable-animated:1.1.0 | Apache-2.0 | Maven POM |
| androidx.cursoradapter:cursoradapter:1.0.0 | Apache-2.0 | Maven POM |
| androidx.drawerlayout:drawerlayout:1.0.0 | Apache-2.0 | Maven POM |
| androidx.customview:customview:1.0.0 | Apache-2.0 | Maven POM |
| androidx.emoji2:emoji2:1.3.0 | Apache-2.0 | Maven POM |
| androidx.emoji2:emoji2-views-helper:1.3.0 | Apache-2.0 | Maven POM |
| androidx.fragment:fragment:1.8.9 | Apache-2.0 | Maven POM |
| androidx.loader:loader:1.0.0 | Apache-2.0 | Maven POM |
| androidx.viewpager:viewpager:1.0.0 | Apache-2.0 | Maven POM |
| androidx.resourceinspection:resourceinspection-annotation:1.0.1 | Apache-2.0 | Maven POM |
| androidx.coordinatorlayout:coordinatorlayout:1.3.0 | Apache-2.0 | Maven POM and LICENSE.txt inside the library |
| androidx.core:core-splashscreen:1.2.0 | Apache-2.0 | Maven POM and LICENSE.txt inside the library |
| androidx.webkit:webkit:1.14.0 | Apache-2.0 | Maven POM and LICENSE.txt inside the library |
| org.apache.cordova:framework:14.0.1 | Apache-2.0 | Maven POM |

**Licence not established** (no POM or licence file for these was found on the build machine; check before publishing an APK): org.jetbrains.kotlin:kotlin-stdlib:2.0.21, org.jetbrains:annotations:23.0.0, androidx.concurrent:concurrent-futures:1.1.0, com.google.guava:listenablefuture:1.0, androidx.interpolator:interpolator:1.0.0, androidx.arch.core:core-common:2.2.0, androidx.arch.core:core-runtime:2.2.0, androidx.startup:startup-runtime:1.1.1, androidx.tracing:tracing:1.2.0, androidx.savedstate:savedstate:1.2.1, androidx.versionedparcelable:versionedparcelable:1.1.1, org.jspecify:jspecify:1.0.0.

## Line-up maths credit

The line-up code in `src/lineup/` is FretSync's own TypeScript, written to compute the constant-Q transform the way [librosa](https://github.com/librosa/librosa) does, so that the numbers match. Thank you to the librosa authors. The librosa library is not shipped, and its licence text is not copied here.

## Other permissive conditions

Apache-2.0 components require the licence, applicable attribution/NOTICE information and identification of changed upstream files; no upstream trademark endorsement is granted. MIT/ISC/BSD/NCSA components require their applicable copyright, permission and warranty/disclaimer text; BSD variants also include their stated attribution/non-endorsement clauses. The retained component-specific texts control. TensorFlow Layers lists both Apache-2.0 and MIT, so both are retained rather than treating them as an either/or choice.

FretSync's worker adapter changes how TensorFlow's platform timer is used at runtime; installed TensorFlow source files are not patched. The model files and WASM binaries are copied unchanged from their npm packages. These facts must be revisited if vendor sources or assets are changed.

## Fonts, icons, pictures and sounds

Fonts are bundled with the app (Latin subset, weights 500, 600 and 700, from the @fontsource npm packages); nothing is fetched from a font service. They are under the SIL Open Font License 1.1, which allows bundling if the copyright notice and licence travel with them.

| Font | Copyright | Licence |
| --- | --- | --- |
| Barlow Condensed | Copyright 2017 The Barlow Project Authors (https://github.com/jpt/barlow) | [SIL OFL 1.1](public/legal/licenses/_fontsource_barlow-condensed_5.3.0-LICENSE.txt) |
| Inter | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) | [SIL OFL 1.1](public/legal/licenses/_fontsource_inter_5.3.0-LICENSE.txt) |
| JetBrains Mono | Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) | [SIL OFL 1.1](public/legal/licenses/_fontsource_jetbrains-mono_5.3.0-LICENSE.txt) |

| Item | Origin |
| --- | --- |
| App icons (web and Android launcher) | Drawn by `scripts/generate-icons.py`; no third-party icon pack |
| Android splash picture | Made for FretSync: the app's name on a dark background |
| Example tune (`example-tune.wav` and its tab) | A short melody made up for FretSync and synthesised by `scripts/generate-example.mjs`; no recording or samples |
| `test-plucks.wav` | Generated by `scripts/generate-tone.mjs` |
| Tuner tones, metronome clicks, guitar and band sounds | Synthesised by FretSync's code; no samples |
| Your own recordings and tab files | Stay on your device and are not part of the app. FretSync grants no rights to them |


## Installed only, not shipped

This includes test/build tools, type declarations and unused/tree-shaken runtime dependencies. Licences governing a tool do not automatically license its generated output under the same terms. If the tool's own code is later redistributed, follow its licence separately. In particular, MPL-licensed Lightning CSS is a build tool here, not the active sound processor.

| Component | Licence | Shipped notice |
| --- | --- | --- |
| @capacitor/cli@8.6.2 | MIT | Installed metadata only; not served |
| @ionic/cli-framework-output@2.2.8 | MIT | Installed metadata only; not served |
| @ionic/utils-array@2.1.6 | MIT | Installed metadata only; not served |
| @ionic/utils-fs@3.1.7 | MIT | Installed metadata only; not served |
| @ionic/utils-object@2.1.6 | MIT | Installed metadata only; not served |
| @ionic/utils-process@2.1.12 | MIT | Installed metadata only; not served |
| @ionic/utils-stream@3.1.7 | MIT | Installed metadata only; not served |
| @ionic/utils-subprocess@3.0.1 | MIT | Installed metadata only; not served |
| @ionic/utils-terminal@2.3.5 | MIT | Installed metadata only; not served |
| @isaacs/fs-minipass@4.0.1 | ISC | Installed metadata only; not served |
| @isaacs/nonrecursive-glob-match@1.1.0 | BlueOak-1.0.0 | Installed metadata only; not served |
| @jridgewell/resolve-uri@3.1.3 | MIT | Installed metadata only; not served |
| @jridgewell/sourcemap-codec@1.6.0 | MIT | Installed metadata only; not served |
| @jridgewell/trace-mapping@0.3.31 | MIT | Installed metadata only; not served |
| @oxc-project/types@0.156.0 | MIT | Installed metadata only; not served |
| @rolldown/binding-win32-x64-msvc@1.2.19 | MIT | Installed metadata only; not served |
| @rolldown/pluginutils@1.1.1 | MIT | Installed metadata only; not served |
| @soundtouchjs/interpolation-strategy-lanczos@2.1.1 | MPL-2.0 | Installed metadata only; not served |
| @types/chai@5.2.3 | MIT | Installed metadata only; not served |
| @types/deep-eql@4.0.2 | MIT | Installed metadata only; not served |
| @types/emscripten@0.0.34 | MIT | Installed metadata only; not served |
| @types/estree@1.0.10 | MIT | Installed metadata only; not served |
| @types/fs-extra@8.1.5 | MIT | Installed metadata only; not served |
| @types/long@4.0.2 | MIT | Installed metadata only; not served |
| @types/node@26.6.6 | MIT | Installed metadata only; not served |
| @types/node-fetch@2.6.13 | MIT | Installed metadata only; not served |
| @types/offscreencanvas@2019.3.0 | MIT | Installed metadata only; not served |
| @types/seedrandom@2.4.34 | MIT | Installed metadata only; not served |
| @types/slice-ansi@4.0.0 | MIT | Installed metadata only; not served |
| @types/webgl-ext@0.0.30 | MIT | Installed metadata only; not served |
| @types/webgl2@0.0.6 | MIT | Installed metadata only; not served |
| @vitest/mocker@5.1.0 | MIT | Installed metadata only; not served |
| @vitest/spy@5.1.0 | MIT | Installed metadata only; not served |
| @webgpu/types@0.1.16 | BSD-3-Clause | Installed metadata only; not served |
| @xmldom/xmldom@0.9.12 | MIT | Installed metadata only; not served |
| ansi-regex@5.0.1 | MIT | Installed metadata only; not served |
| ansi-styles@4.3.0 | MIT | Installed metadata only; not served |
| argparse@1.0.10 | MIT | Installed metadata only; not served |
| assertion-error@2.0.1 | MIT | Installed metadata only; not served |
| astral-regex@2.0.0 | MIT | Installed metadata only; not served |
| asynckit@0.4.0 | MIT | Installed metadata only; not served |
| at-least-node@1.0.0 | ISC | Installed metadata only; not served |
| balanced-match@4.0.4 | MIT | Installed metadata only; not served |
| base64-js@1.5.1 | MIT | Installed metadata only; not served |
| big-integer@1.6.52 | Unlicense | Installed metadata only; not served |
| bplist-creator@0.1.0 | MIT | Installed metadata only; not served |
| bplist-parser@0.3.1 | MIT | Installed metadata only; not served |
| bplist-parser@0.3.2 | MIT | Installed metadata only; not served |
| brace-expansion@5.0.13 | MIT | Installed metadata only; not served |
| buffer-crc32@0.2.13 | MIT | Installed metadata only; not served |
| call-bind-apply-helpers@1.0.2 | MIT | Installed metadata only; not served |
| chai@6.3.0 | MIT | Installed metadata only; not served |
| chalk@4.1.2 | MIT | Installed metadata only; not served |
| chownr@3.0.0 | BlueOak-1.0.0 | Installed metadata only; not served |
| cliui@7.0.4 | ISC | Installed metadata only; not served |
| color-convert@2.0.1 | MIT | Installed metadata only; not served |
| color-name@1.1.4 | MIT | Installed metadata only; not served |
| combined-stream@1.0.8 | MIT | Installed metadata only; not served |
| commander@12.1.0 | MIT | Installed metadata only; not served |
| core-js@3.29.1 | MIT | Installed metadata only; not served |
| cross-spawn@7.0.6 | MIT | Installed metadata only; not served |
| debug@4.4.3 | MIT | Installed metadata only; not served |
| define-lazy-prop@2.0.0 | MIT | Installed metadata only; not served |
| delayed-stream@1.0.0 | MIT | Installed metadata only; not served |
| detect-libc@2.1.2 | Apache-2.0 | Installed metadata only; not served |
| dunder-proto@1.0.1 | MIT | Installed metadata only; not served |
| elementtree@0.1.7 | Apache-2.0 | Installed metadata only; not served |
| emoji-regex@8.0.0 | MIT | Installed metadata only; not served |
| env-paths@2.2.1 | MIT | Installed metadata only; not served |
| es-define-property@1.0.1 | MIT | Installed metadata only; not served |
| es-errors@1.3.0 | MIT | Installed metadata only; not served |
| es-module-lexer@2.3.2 | MIT | Installed metadata only; not served |
| es-object-atoms@1.1.2 | MIT | Installed metadata only; not served |
| es-set-tostringtag@2.1.0 | MIT | Installed metadata only; not served |
| escalade@3.2.0 | MIT | Installed metadata only; not served |
| estree-walker@3.0.3 | MIT | Installed metadata only; not served |
| expect-type@1.4.0 | Apache-2.0 | Installed metadata only; not served |
| fake-indexeddb@6.2.8 | Apache-2.0 | Installed metadata only; not served |
| fd-slicer@1.1.0 | MIT | Installed metadata only; not served |
| fdir@6.5.0 | MIT | Installed metadata only; not served |
| form-data@4.0.6 | MIT | Installed metadata only; not served |
| fs-extra@11.4.1 | MIT | Installed metadata only; not served |
| fs-extra@9.1.0 | MIT | Installed metadata only; not served |
| function-bind@1.1.2 | MIT | Installed metadata only; not served |
| get-caller-file@2.0.5 | ISC | Installed metadata only; not served |
| get-intrinsic@1.3.0 | MIT | Installed metadata only; not served |
| get-proto@1.0.1 | MIT | Installed metadata only; not served |
| glob@14.0.6 | BlueOak-1.0.0 | Installed metadata only; not served |
| gopd@1.2.0 | MIT | Installed metadata only; not served |
| graceful-fs@4.2.12 | BlueOak-1.0.0 | Installed metadata only; not served |
| has-flag@4.0.0 | MIT | Installed metadata only; not served |
| has-symbols@1.1.0 | MIT | Installed metadata only; not served |
| has-tostringtag@1.0.2 | MIT | Installed metadata only; not served |
| hasown@2.0.4 | MIT | Installed metadata only; not served |
| inherits@2.0.4 | ISC | Installed metadata only; not served |
| ini@4.1.3 | ISC | Installed metadata only; not served |
| is-docker@2.2.1 | MIT | Installed metadata only; not served |
| is-fullwidth-code-point@3.0.0 | MIT | Installed metadata only; not served |
| is-wsl@2.2.0 | MIT | Installed metadata only; not served |
| isexe@2.0.0 | ISC | Installed metadata only; not served |
| jsonfile@6.2.1 | MIT | Installed metadata only; not served |
| kleur@3.0.3 | MIT | Installed metadata only; not served |
| kleur@4.1.5 | MIT | Installed metadata only; not served |
| lightningcss@1.33.0 | MPL-2.0 | Installed metadata only; not served |
| lightningcss-win32-x64-msvc@1.33.0 | MPL-2.0 | Installed metadata only; not served |
| lru-cache@11.5.3 | BlueOak-1.0.0 | Installed metadata only; not served |
| magic-string@1.4.5 | MIT | Installed metadata only; not served |
| math-intrinsics@1.1.0 | MIT | Installed metadata only; not served |
| mime-db@1.52.0 | MIT | Installed metadata only; not served |
| mime-types@2.1.35 | MIT | Installed metadata only; not served |
| minimatch@11.0.9 | BlueOak-1.0.0 | Installed metadata only; not served |
| minipass@7.1.3 | BlueOak-1.0.0 | Installed metadata only; not served |
| minizlib@3.1.0 | MIT | Installed metadata only; not served |
| ms@2.1.3 | MIT | Installed metadata only; not served |
| nanoid@3.3.20 | MIT | Installed metadata only; not served |
| native-run@2.1.0 | MIT | Installed metadata only; not served |
| node-fetch@2.6.13 | MIT | Installed metadata only; not served |
| obug@3.0.0 | MIT | Installed metadata only; not served |
| open@8.4.2 | MIT | Installed metadata only; not served |
| package-json-from-dist@1.0.1 | BlueOak-1.0.0 | Installed metadata only; not served |
| path-key@3.1.1 | MIT | Installed metadata only; not served |
| path-scurry@3.0.0 | BlueOak-1.0.0 | Installed metadata only; not served |
| pend@1.2.0 | MIT | Installed metadata only; not served |
| picocolors@1.1.1 | ISC | Installed metadata only; not served |
| picomatch@4.0.7 | MIT | Installed metadata only; not served |
| playwright@1.58.2 | Apache-2.0 | Installed metadata only; not served |
| playwright-core@1.58.2 | Apache-2.0 | Installed metadata only; not served |
| plist@3.1.1 | MIT | Installed metadata only; not served |
| postcss@8.5.33 | MIT | Installed metadata only; not served |
| prompts@2.4.2 | MIT | Installed metadata only; not served |
| readable-stream@3.6.2 | MIT | Installed metadata only; not served |
| regenerator-runtime@0.13.11 | MIT | Installed metadata only; not served |
| require-directory@2.1.1 | MIT | Installed metadata only; not served |
| rimraf@6.1.4 | BlueOak-1.0.0 | Installed metadata only; not served |
| safe-buffer@5.2.1 | MIT | Installed metadata only; not served |
| sax@1.1.4 | ISC | Installed metadata only; not served |
| semver@7.8.6 | ISC | Installed metadata only; not served |
| shebang-command@2.0.0 | MIT | Installed metadata only; not served |
| shebang-regex@3.0.0 | MIT | Installed metadata only; not served |
| signal-exit@3.0.7 | ISC | Installed metadata only; not served |
| simple-plist@1.3.1 | MIT | Installed metadata only; not served |
| sisteransi@1.0.5 | MIT | Installed metadata only; not served |
| slice-ansi@4.0.0 | MIT | Installed metadata only; not served |
| source-map-js@1.2.2 | BSD-3-Clause | Installed metadata only; not served |
| split2@4.2.0 | ISC | Installed metadata only; not served |
| sprintf-js@1.0.3 | BSD-3-Clause | Installed metadata only; not served |
| std-env@4.3.0 | MIT | Installed metadata only; not served |
| stream-buffers@2.2.0 | Unlicense | Installed metadata only; not served |
| string_decoder@1.3.0 | MIT | Installed metadata only; not served |
| string-width@4.2.3 | MIT | Installed metadata only; not served |
| strip-ansi@6.0.1 | MIT | Installed metadata only; not served |
| supports-color@7.2.0 | MIT | Installed metadata only; not served |
| tar@7.5.23 | BlueOak-1.0.0 | Installed metadata only; not served |
| through2@4.0.2 | MIT | Installed metadata only; not served |
| tinybench@6.2.3 | MIT | Installed metadata only; not served |
| tinyexec@1.3.1 | MIT | Installed metadata only; not served |
| tinyglobby@0.2.17 | MIT | Installed metadata only; not served |
| tr46@0.0.3 | MIT | Installed metadata only; not served |
| tree-kill@1.2.2 | MIT | Installed metadata only; not served |
| tslib@2.9.1 | 0BSD | Installed metadata only; not served |
| typescript@5.9.3 | Apache-2.0 | Installed metadata only; not served |
| undici-types@8.9.0 | MIT | Installed metadata only; not served |
| universalify@2.0.1 | MIT | Installed metadata only; not served |
| untildify@4.0.0 | MIT | Installed metadata only; not served |
| util-deprecate@1.0.2 | MIT | Installed metadata only; not served |
| vitest@5.1.0 | MIT | Installed metadata only; not served |
| webidl-conversions@3.0.1 | BSD-2-Clause | Installed metadata only; not served |
| whatwg-url@5.0.0 | MIT | Installed metadata only; not served |
| which@2.0.2 | ISC | Installed metadata only; not served |
| why-is-node-running@3.2.1 | MIT | Installed metadata only; not served |
| wrap-ansi@7.0.0 | MIT | Installed metadata only; not served |
| xcode@4.0.0 | Apache-2.0 | Installed metadata only; not served |
| xml2js@0.6.2 | MIT | Installed metadata only; not served |
| xmlbuilder@11.0.1 | MIT | Installed metadata only; not served |
| xmlbuilder@15.1.1 | MIT | Installed metadata only; not served |
| y18n@5.0.8 | ISC | Installed metadata only; not served |
| yallist@5.0.0 | BlueOak-1.0.0 | Installed metadata only; not served |
| yargs@16.2.2 | MIT | Installed metadata only; not served |
| yargs-parser@20.2.9 | ISC | Installed metadata only; not served |
| yauzl@2.10.0 | MIT | Installed metadata only; not served |

The PWA icon generator also uses Python and Pillow as development tools, not shipped browser libraries. For these generated icons, the recorded tools were Python 3.12.10 (PSF-2.0) and Pillow 12.1.1 (MIT-CMU). Their code is not embedded in the original PNG/SVG output. [Python licence](https://docs.python.org/3.12/license.html), [Pillow licence](https://github.com/python-pillow/Pillow/blob/12.1.1/LICENSE), [local tool evidence](public/legal/evidence/icon-generator-tools.json). Update this evidence if icons are regenerated with different tools.

## Distribution files and reproducibility

- `public/legal/index.html`: the notices page opened from the app's Privacy screen.
- `public/legal/inventory.json`: package versions, classification, asset hashes, source archive hash and native-build evidence.
- `public/legal/licenses/`: licence texts and package notices.
- `public/legal/sources/`: the SoundTouchJS source copy and its provenance.
- `public/legal/evidence/`: TensorFlow native-build and Android library records.

A new dependency, vendor change, sample, font, model or icon needs a new look at this list.

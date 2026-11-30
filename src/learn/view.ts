import {learnCopy} from '../content/en';

export const learnMarkup=`
<h1 class="sr-only">Song</h1>
<input id="file" type="file" accept=".mp3,.wav,.flac,.ogg,.json,audio/*,application/json" multiple hidden>
<input id="tab-file" type="file" multiple hidden>
<div id="find-tab" class="find-tab" hidden>
 <div class="find-tab-card" role="dialog" aria-modal="true" aria-labelledby="find-tab-title">
  <div class="sheet-head"><h2 id="find-tab-title">Add a tab file</h2><button type="button" id="find-tab-close" class="pill-button">Close</button></div>
  <div class="find-tab-body">
   <p id="find-tab-status" class="find-tab-status" role="alert"></p>
   <div id="find-tab-parts" class="find-tab-parts">
    <h3>Choose the part to use</h3>
    <p id="find-tab-parts-from" class="small muted"></p>
    <fieldset class="find-tab-fieldset"><legend class="sr-only">Parts in this tab</legend><div id="find-tab-part-list"></div></fieldset>
    <div class="find-tab-actions"><button type="button" id="find-tab-use" class="primary">Use this part</button></div>
   </div>
   <div id="find-tab-working" class="find-tab-working" hidden>
    <p id="find-tab-working-label" role="status"></p>
    <progress aria-label="Lining the tab up"></progress>
    <p class="small muted">Please keep this page open.</p>
    <div class="find-tab-actions"><button type="button" id="find-tab-cancel">Cancel</button></div>
   </div>
  </div>
 </div>
</div>
<section id="song-empty" class="song-empty">
 <h2>Pick a song to practise</h2>
 <p class="empty-lede">Add an audio file or a tab from this device. Nothing leaves your device.</p>
 <div class="song-empty-actions"><button id="add-song-open-empty" type="button" class="key pri primary big" data-add-song>Add a song</button><button id="choose-recording" data-primary-upload class="key big">Choose a recording</button><button id="add-tab-empty" type="button" class="key big" data-add-tab>Add a tab file</button><button id="testtrack" class="key big">Try the example song</button></div>
 <p class="small muted">Choose a solo or isolated guitar recording for the clearest notes.</p>
 <p class="song-drop-hint small muted">Drop an MP3, WAV, FLAC or OGG recording here. If you have a prepared notes file (.fretsync-notes.json), drop it together with the recording.</p>
 <section class="song-library" data-library hidden aria-label="Your songs"></section>
</section>
<section id="analysis" class="surface song-loading" hidden aria-label="Finding the notes">
 <strong id="analysis-file" hidden></strong>
 <p id="analysislabel" role="status">Reading the file…</p>
 <progress id="analysisprogress" aria-label="Transcription progress" max="1"></progress>
 <button id="cancel">Cancel</button>
</section>
<p id="song-notice" class="tool-note" role="status" hidden></p>
<button id="song-recheck-error" hidden>Re-check speed-up methods</button>
<div id="song-ready" hidden>
 <select id="note-mode" hidden aria-hidden="true" tabindex="-1"><option value="lead">Lead line</option><option value="chords">Lead and chords</option><option value="everything">Everything</option></select>
 <div id="library-status-slot" class="library-status-slot"></div>
 <section id="songs-panel" class="side-sheet songs-panel" role="dialog" aria-labelledby="songs-title" hidden>
  <div class="sheet-head"><h2 id="songs-title">Your songs</h2><button id="songs-close" class="menu-btn round" type="button" aria-label="Close">✕</button></div>
  <div class="songs-body">
   <section class="song-library" data-library hidden aria-label="Your songs"></section>
   <div class="songs-actions"><button id="songs-choose" class="key" type="button">Choose a recording</button><button id="songs-add-tab" class="key" type="button" data-add-tab>Add a tab file</button><a class="key" href="#backup">Saved songs and backup</a></div>
  </div>
 </section>

<div class="stage-top">
 <section id="no-tab" class="no-tab" aria-label="No tab yet" hidden>
  <p class="no-tab-text"><strong>No tab for this song yet.</strong> If you have a notes file for it (ends in .fretsync-notes.json), choose it with Add a song.</p>
  <div class="no-tab-actions"><button type="button" id="no-tab-guess" class="quiet-button">Let FretSync guess the notes</button></div>
 </section>

 <section class="tab-lane" id="tab-lane" aria-label="Tab" hidden>
  <canvas id="tab-canvas" tabindex="0" role="slider" aria-label="Tab position. Left and right arrows move one note." aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"></canvas>
  <div class="timing-body" id="timing-body" role="group" aria-label="Timing" hidden>
   <div class="timing-main"><button type="button" id="timing-close" class="key small-key timing-close">Done</button>
    <div class="timing-row"><span class="timing-label">Move the whole tab</span>
     <div class="timing-nudge" role="group" aria-label="Move the whole tab against the recording">
      <button type="button" id="timing-much-earlier" aria-label="Much earlier, half a second">Much earlier <small>0.5 s</small></button>
      <button type="button" id="timing-earlier" aria-label="Earlier, 0.05 seconds. Hold Shift for half a second.">Earlier <small>0.05 s</small></button>
      <button type="button" id="timing-later" aria-label="Later, 0.05 seconds. Hold Shift for half a second.">Later <small>0.05 s</small></button>
      <button type="button" id="timing-much-later" aria-label="Much later, half a second">Much later <small>0.5 s</small></button>
     </div>
    </div>
    <div class="timing-row"><span class="timing-label">Or tap along</span>
     <button type="button" id="timing-tap" class="timing-tap" aria-keyshortcuts="T">This note is now <kbd>T</kbd></button>
    </div>
    <p id="timing-target" class="small timing-target"></p>
    <p class="small muted timing-help">Click a note in the tab, then press the button the moment you hear that note. With nothing clicked, the next note after the red line is used. Two or more taps stretch the tab to fit.</p>
   </div>
   <div class="timing-side">
    <ol id="timing-points" class="timing-points" aria-label="Your tap points"></ol>
    <div class="timing-row timing-actions">
     <button type="button" id="timing-undo">Undo last</button><button type="button" id="timing-reset">Reset</button>
     <button type="button" id="timing-save" hidden>Save timing on this device</button>
    </div>
    <p id="timing-message" class="small timing-message" role="status"></p>
   </div>
  </div>
 </section>

</div>

 <section class="song-neck" id="song-fretboard" tabindex="-1" aria-label="Fretboard">
  <div id="fretboard-wrap"><canvas id="fretboard" aria-label="Six-string guitar fretboard"></canvas><div id="fret-numbers" aria-hidden="true"></div><p id="song-quiet" hidden>No clear guitar here</p></div>
  <div class="song-read">
   <div class="song-now" id="now-note" aria-hidden="true">&nbsp;</div>
   <div class="song-where"><span id="now-label">Play now</span><output id="step-counter" role="status" hidden></output><span id="now-where"></span></div>
   <div class="song-sub">
    <button id="reject-pass" class="quiet-button" hidden>Reject this pass</button>
   </div>
   <div class="song-then" id="then-read" aria-hidden="true">Then <b id="then-note"></b></div>
  </div>
  <p id="notes-left-out" class="small muted" hidden></p>
 </section>

 <section class="song-time" id="song-audio" aria-label="Where you are in the song">
  <canvas id="wave" tabindex="0" role="slider" aria-label="Waveform position" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"></canvas>
  <div id="bars-ready" hidden>
   <div class="bars-mode" aria-label="Waveform mode" role="group">
    <button id="bars-mode-anchor" aria-pressed="false">Set bar 1</button><button id="bars-mode-select" aria-pressed="true">Select bars</button>
   </div>
   <div class="bars-selection">
    <button id="bars-loop-1">Loop this bar</button><button id="bars-loop-2">Loop 2 bars</button><button id="bars-loop-4">Loop 4 bars</button>
    <button id="bars-previous">Previous bars</button><button id="bars-next">Next bars</button>
   </div>
   <output id="bars-selected" aria-label="Selected bars"></output>
   <span id="bars-count-tempo" hidden></span>
  </div>
 </section>
 <section id="practice-settings" class="sheet" role="dialog" aria-labelledby="practice-title" hidden>
  <div class="sheet-head"><h2 id="practice-title">Practice settings</h2><button id="practice-close" class="pill-button">Close</button></div>
  <div class="sheet-body">
   <label class="song-detail"><span>Detail</span><input id="song-detail" aria-label="Detail" type="range" min="0" max="100" value="50"></label>
   <label class="song-speed"><span>Speed</span><input id="speed" aria-label="Playback speed" type="range" min="40" max="120" value="75"></label>
   <label class="check-row" id="countin-switch"><input id="countin" role="switch" type="checkbox" checked> Count-in before playing</label>
   <details id="song-bars" class="song-bars">
    <summary>Bars</summary>
    <p id="bars-status" class="small muted" role="status"></p>
    <div class="bars-setup">
     <label>Song tempo <span id="bars-unit">BPM</span><input id="bars-tempo" type="number" min="20" max="400" step="0.1" inputmode="decimal" placeholder="BPM"></label>
     <div id="bars-tempo-nudge" class="bars-nudge" hidden><button id="bars-slower" aria-label="Decrease song tempo by 0.1 BPM">−0.1</button><button id="bars-faster" aria-label="Increase song tempo by 0.1 BPM">+0.1</button></div>
     <button id="bars-tap">Tap along</button>
     <label>Beats per bar <select id="bars-meter"><option value="2">2 (2/4)</option><option value="3">3 (3/4)</option><option value="4" selected>4 (4/4)</option><option value="6">6 (6/8)</option></select></label>
     <button id="bars-anchor">Bar 1 starts here</button>
    </div>
    <p id="bars-meter-hint" class="small muted" hidden>In 6/8, enter or tap two dotted-quarter beats per bar.</p>
    <div id="bars-adjust" class="bars-adjust" hidden><span id="bars-position"></span><button id="bars-earlier" aria-label="Move bar 1 earlier by 0.01 seconds">−.01 s</button><button id="bars-later" aria-label="Move bar 1 later by 0.01 seconds">+.01 s</button><button id="bars-clear">Clear grid</button></div>
   </details>
   <details class="song-loop-options"><summary>Loop controls</summary><div class="looptools">
    <button id="zoomloop">Zoom to loop</button><button id="wholetrack">Show whole track</button><button id="clearloop">Clear loop</button>
    <button id="aminus" aria-label="Move A back 0.05 seconds">A −.05</button><button id="aplus" aria-label="Move A forward 0.05 seconds">A +.05</button>
    <button id="bminus" aria-label="Move B back 0.05 seconds">B −.05</button><button id="bplus" aria-label="Move B forward 0.05 seconds">B +.05</button>
   </div></details>
   <div id="song-neck-settings"><label>Tuning <select id="tuning"><option>Standard</option></select></label><label>Preferred position <select id="zone"><option>Auto</option><option>Open</option><option>Frets 5–9</option><option>Frets 12–15</option></select></label></div>
   <div class="song-count" id="song-audio-settings">
    <label class="song-bpm" id="song-count-tempo"><span>Count-in BPM</span><input id="bpm" type="number" min="30" max="240" value="100" aria-label="Count-in BPM"></label><button id="tap" aria-label="Tap count-in tempo">Tap</button>
   </div>
   <details class="tool-details" id="song-trainer"><summary>Speed trainer</summary>
    <div class="trainerfields"><label>Start speed <input id="start" type="number" min="40" max="120" value="50"></label><label>Target speed <input id="target" type="number" min="40" max="120" value="100"></label><label>Increment <input id="increment" type="number" min="1" max="40" value="5"></label><label>Loops per step <input id="passes" type="number" min="1" max="20" value="2"></label></div>
    <button id="trainer">Enable trainer</button>
    <p id="trainstatus"></p><div class="progress"><div id="progress"></div></div>
   </details>
   <div id="prepared-controls" class="prepared-controls">
    <p id="prepared-info" class="small muted"></p>
    <div><button id="prepared-use" type="button">Use prepared notes…</button> <button id="prepared-back" type="button" hidden>Back to FretSync's own notes</button></div>
    <input id="prepared-file" type="file" accept=".json,application/json" hidden>
   </div>
   <details class="tool-details" id="song-technical"><summary>Details</summary>
    <p id="status"></p>
    <label>Note confidence <strong id="confidencevalue">50%</strong><input id="confidence" aria-label="Note confidence threshold" type="range" min="15" max="90" value="50"></label>
    ${learnCopy.m002}
    <p id="detail"></p>
    <button id="recheck">Re-check speed-up methods</button>
    <div id="song-diagnostics"></div>
   </details>
   <details class="tool-details"><summary>How this works</summary>
    <p>Drag A and B on the waveform to loop a phrase. Use the arrow keys to move the waveform position, then choose Set A or Set B.</p>
    <p>Step through the notes to hear each position. Use Previous or Next to move between notes.</p>
   </details>
  </div>
 </section>

 <div id="song-bar" class="song-bar" role="group" aria-label="Playback">
  <div class="cl">
   <button id="restart" class="key back" type="button" aria-label="Back to loop start"><svg width="58" height="40" viewBox="0 0 58 40" aria-hidden="true" focusable="false"><rect x="2" y="4" width="7" height="32" rx="1.5" fill="currentColor"/><path d="M33 4 L11 20 L33 36Z M56 4 L34 20 L56 36Z" fill="currentColor"/></svg></button>
   <button id="play" class="key play" data-state="play" type="button"><svg class="i-play" width="48" height="54" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg><svg class="i-pause" width="44" height="54" viewBox="0 0 44 54" aria-hidden="true" focusable="false"><rect x="4" y="2" width="12" height="50" rx="2.5" fill="currentColor"/><rect x="28" y="2" width="12" height="50" rx="2.5" fill="currentColor"/></svg><span class="sr-only" id="play-text">Play</span></button>
   <button id="loop" class="key loop" type="button" aria-pressed="true" aria-label="Loop"><svg width="56" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg></button>
  </div>
  <div class="speed" id="bar-speed"><button id="slower" class="key pm" type="button" aria-label="Slower"><svg width="44" height="8" aria-hidden="true"><rect width="44" height="7" rx="3" fill="currentColor"/></svg></button><div class="readbox"><small>Original: 100%</small><strong id="speedvalue">75%</strong></div><button id="faster" class="key pm" type="button" aria-label="Faster"><svg width="44" height="44" aria-hidden="true"><rect y="18" width="44" height="7" rx="3" fill="currentColor"/><rect x="18.5" width="7" height="44" rx="3" fill="currentColor"/></svg></button></div>
 </div>
</div>
<div class="scrim" id="more-scrim" hidden></div>
<aside id="more-sheet" class="side-sheet more-sheet" role="dialog" aria-labelledby="more-title" hidden>
 <div class="sheet-head"><h2 id="more-title">More</h2><button id="more-close" class="menu-btn round" type="button" aria-label="Close">✕</button></div>
 <div class="more-body">
  <div><h3>Song</h3><div class="row"><button id="add-song-open" class="chip" type="button" data-add-song>Add a song</button><button type="button" class="chip" id="timing-toggle" aria-expanded="false" aria-controls="timing-body"><span class="timing-title">Timing</span> <small id="timing-state" class="timing-state">on time</small></button><button id="choose-next-recording" class="chip" type="button">Choose a recording</button><button id="choose-another-song" class="chip" type="button" hidden>Choose another song</button></div></div>
  <div class="more-song"><h3>Show</h3><div class="row note-view" id="note-view" role="group" aria-label="Notes to show"><button type="button" class="chip" data-note-mode="lead" aria-pressed="true">Lead line</button><button type="button" class="chip" data-note-mode="chords" aria-pressed="false">Lead and chords</button><button type="button" class="chip" data-note-mode="everything" aria-pressed="false">Everything</button></div></div>
  <div class="more-song"><h3>Zoom</h3><div class="row tab-zoom" role="group" aria-label="Tab zoom"><button type="button" class="chip" id="tab-wider">Wider</button><button type="button" class="chip" id="tab-closer">Closer</button></div></div>
  <div class="more-song"><h3>Step through notes</h3><div class="row"><button id="prev" class="chip" type="button" aria-label="Previous note">‹ Previous note</button><button id="next" class="chip" type="button" aria-label="Next note">Next note ›</button><button id="step" class="chip" type="button" aria-label="Step through the notes">Step through the notes</button><span id="song-step-actions" hidden><button id="live" class="chip" type="button">Live view</button></span></div></div>
  <div class="more-song"><h3>Loop ends</h3><div class="row ab-pair"><button id="seta" class="chip" type="button" aria-label="Set A (A)">Set A</button><button id="setb" class="chip" type="button" aria-label="Set B (B)">Set B</button></div></div>
  <div class="more-lines">
   <button id="wave-toggle" class="line" type="button" aria-pressed="false"><span>Waveform behind the tab</span><span class="sw" aria-hidden="true"></span></button>
   <div id="keep-audio-offer" class="song-offer" hidden>
    <label class="line"><span>Keep original audio</span><input type="checkbox" id="keep-audio-now" role="switch" class="switch"></label>
    <p class="small muted">Songs listed in Your songs keep their recording. For any other song, choose the file again after closing FretSync, or switch on Keep original audio.</p>
    <output id="keep-audio-status" role="status"></output>
   </div>
   <button id="practice-open" class="line" type="button" aria-controls="practice-settings" aria-expanded="false"><span>Practice settings</span><span aria-hidden="true">›</span></button>
   <details class="tab-legend" id="tab-legend"><summary class="line"><span>What the marks mean</span><span aria-hidden="true">›</span></summary>
    <dl>
     <div><dt>Number</dt><dd>The fret to press on that string. 0 is the open string.</dd></div>
     <div><dt>Line after a number</dt><dd>The note keeps ringing.</dd></div>
     <div><dt>Arrow with full, ½ or 1½</dt><dd>Bend the string up by that much.</dd></div>
     <div><dt>h on a curve</dt><dd>Hammer-on: sound the next note with a finger, no pick.</dd></div>
     <div><dt>p on a curve</dt><dd>Pull-off: lift the finger to sound the lower note.</dd></div>
     <div><dt>/ after a number</dt><dd>Slide up or down to the next note.</dd></div>
     <div><dt>Wavy line</dt><dd>Vibrato: shake the note.</dd></div>
     <div><dt>&lt;12&gt;</dt><dd>Harmonic: touch the string lightly over the fret.</dd></div>
     <div><dt>PM</dt><dd>Palm mute: rest the side of your picking hand on the strings.</dd></div>
     <div><dt>(5)</dt><dd>Ghost note: barely sounded.</dd></div>
     <div><dt>Amber line</dt><dd>Where the recording is now. Click the lane to jump, or drag it to scrub.</dd></div>
    </dl>
   </details>
  </div>
  <p class="status more-song" id="more-source-line"></p>
 </div>
</aside>`;

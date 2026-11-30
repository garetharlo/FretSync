const songCount=(count:number)=>count+' '+(count===1?'song':'songs');
import {BRAND} from './brand';
export const en={
 brand:BRAND,
 nav:{home:'Home',learn:'Song',tuner:'Tuner',metronome:'Metronome',theory:'Explore',memory:'Fretboard memory',jam:'Jam tracks',settings:'Your guitar',backup:'Saved songs & backup',privacy:'Privacy & licences'},
 home:{eyebrow:'Your daily practice space',title:'A little more in tune.',intro:'Find your sound. Take one phrase at a time. Make a little room for music.',tuner:'Tune your guitar',demo:'Try a first song',demoHint:'A short made-up tune with its tab. A simple place to start.',learn:'Song',learnHint:'Your recording. Your pace. Every note in reach.',metro:'Keep good time',metroHint:'A clear beat, from the first count to your next tempo.',saved:'Pick up where you left off',empty:'Your songs will appear here after you import a recording.',open:'Open song',missing:'Audio not stored, load the file again',stored:'Audio available offline',unnamed:'A song from your earlier app',reference:'A reference is the pitch we tune other notes against.',local:'Local by design',localHint:'No account. No uploads. Just you and your guitar.'},
 welcome:{eyebrow:'Make yourself at home',title:`Welcome to ${BRAND.name}.`,intro:'You can start playing now and set up your guitar whenever you like.',personalize:'Set up your guitar',instrument:'Your guitar',hand:'Which way do you play?',level:'How does playing feel?',start:'Use these settings',skip:'Use the defaults'},
 settings:{title:'Your guitar, everywhere.',intro:'These choices follow you into the tuner and every fretboard.',instrument:'Instrument',level:'Experience',hand:'Left-handed fretboards',tuning:'Open-string tuning',custom:'Custom',customHint:'Low string to high string, for example E2 A2 D3 G3 B3 E4. Use # or b for sharps and flats.',capo:'Capo fret',capoHint:'A capo is a clamp that raises every open string. Fret labels start at the capo unless you choose absolute frets.',absolute:'Show absolute fret numbers',reference:'Reference A (Hz)',referenceHint:'440 Hz is usual. This affects the tuner and reference sounds; it does not retune your recording.',audio:'Keep a copy of original audio in this browser',audioHint:'Off by default. Applies when you next load a song. Existing stored copies are kept until you remove them.',save:'Save guitar settings',saved:'Your guitar settings are saved.',invalid:'Use six note names between E1 and E6, such as E2 A2 D3 G3 B3 E4.',electric:'Electric · 6 strings',acoustic:'Acoustic · 6 strings',classical:'Classical · 6 strings',starting:'I’m finding my feet',comfortable:'I know my way around',experienced:'I play regularly',right:'Right-handed',left:'Left-handed'},
 tuner:{eyebrow:'Listen. Adjust. Let it ring.',title:'Find your centre.',intro:'Play one string gently. Let it settle before you turn the peg.',start:'Use microphone',stop:'Stop listening',mode:'Listen for',auto:'Automatic · any string',listen:'Play one string',uncertain:'Let one string ring',matched:'✓ In tune',flat:'Too low · tighten',sharp:'Too high · loosen',flatLabel:'FLAT · LOWER',sharpLabel:'SHARP · HIGHER',centre:'IN TUNE',help:'A cent is a tiny pitch step. One fret is 100 cents. Aim for −5 to +5.',strings:'Hear a reference string',referenceHint:'Tap a string to hear its target. Listening pauses so the reference is not mistaken for your guitar.',string:'String',chromatic:'Any note · chromatic',distance:(name:string,number:number,cents:number)=>'String '+number+' ('+name+') is '+Math.round(Math.abs(cents))+' cents '+(cents<0?'too low. Tighten it gently.':'too high. Loosen it gently.'),microphoneLabel:'Microphone',test:'Try a signal one fret above the lowest string',testStatus:'Generated reference signal · not the physical microphone',permission:{off:'Microphone off. It starts only when you ask.',asking:'Waiting for microphone permission. Your browser may show a question.',listening:'Listening on this device. Nothing is recorded or uploaded.',denied:'Microphone permission was denied. Allow it in your browser’s site settings, then choose Ask again.',missing:'No microphone was found. Connect one, then try again.',busy:'The microphone is busy. Close another app using it, then try again.',unsupported:'Microphone access is unavailable. Open the app on HTTPS or localhost in a current browser.',error:'The microphone could not start. Check your input device and try again.'},again:'Ask again',frequency:(hz:number,confidence:number)=>`${hz.toFixed(1)} Hz · ${Math.round(confidence*100)}% clarity`,offset:(c:number)=>`${c>0?'+':''}${Math.round(c)} cents`,targets:(capo:number)=>`Sounding strings · capo ${capo}`},
 metro:{eyebrow:'A steady place to begin',title:'Make room for the beat.',intro:'Start comfortably. Stay with the pulse. Let the speed come later.',start:'Start metronome',stop:'Stop metronome',bpm:'Beats per minute',tap:'Tap tempo',meter:'Beats in a bar',subdivision:'Parts of each beat',beatOnly:'Beat only',duplets:'2 even parts',triplets:'3 even parts',sixteenths:'4 even parts',volume:'Click volume',sound:'Click sound',wood:'Wood',bright:'Bright',soft:'Soft',accents:'Accents · tap a beat to make it stronger',accentHint:'The first beat anchors the bar. An accent is a stronger click.',trainer:'Build speed by bars',increment:'Add BPM',bars:'Every bars',target:'Stop increasing at',trainerHint:'A bar is one complete group of beats. The increase happens on the next bar, never halfway through.',ready:'Ready when you are',bar:(bar:number,bpm:number)=>`Bar ${bar} · ${Math.round(bpm)} BPM`,compound:(bpm:number)=>`${bpm} long beats per minute · ${bpm*3} short eighth notes per minute`,simple:'Tap the beat you want to follow. Changing these controls restarts the bar.',seven:'Seven short beats, grouped 2 + 2 + 3.',stopped:'Metronome stopped.'},
 backup:{title:'Keep your practice yours.',intro:'Your notes and progress stay in this browser. A backup gives you a copy you can move or restore.',songs:'Your saved songs',export:'Make a backup',with:'Include stored audio',withHint:'Only files you chose to store are included. A backup without audio keeps notes, fixes, settings and loop points.',download:'Download backup',invalid:'This file is not a supported backup. Your saved data has not changed.',import:'Restore a backup',choose:'Choose backup file',merge:'Merge · keep my existing versions',replace:'Replace · use the backup as my whole library',mergeHint:'Adds missing songs and settings. Your existing notes, fixes and settings win where both copies contain the same item. Missing audio can be filled from the backup.',replaceHint:'Uses this backup as your whole library. You can undo the last replacement here.',confirm:'Restore this backup',cancel:'Cancel',ready:'Backup downloaded. Keep it somewhere safe.',restored:'Backup restored.',undo:'Undo last replacement',undoHint:'Returns to the library and settings from before Replace. Changes since then will be discarded.',undone:'Your previous library and settings are restored.',replaceConfirm:(current:number,incoming:number)=>'Replace your '+songCount(current)+' with '+songCount(incoming)+' from this backup? You can undo this in Backup.',restorePreview:(current:number,incoming:number,audio:number,replace:boolean)=>songCount(incoming)+' after restore, '+audio+' with audio.'+(replace?' This will replace your current '+songCount(current)+'.':''),working:'Working on your backup…',tooLarge:'This backup is larger than 200 MB. Try a backup without audio.',removeAudio:'Remove stored audio',removeConfirm:'Remove this stored audio copy? Its notes and progress stay. You can load the original file again.',removed:'Stored audio removed. Notes and progress kept.',storage:'Storage on this device',persist:'Ask browser to protect saved data',persistYes:'The browser agreed to protect saved data. Keep backups too.',persistNo:'The browser could not promise to keep this data. A downloaded backup is the safest copy.',quota:'Storage is getting full. Back up your library and remove stored audio copies before adding more.',unavailable:'Storage space estimates are unavailable in this browser.',space:(used:number,total:number|null,audio:number)=>`${used.toFixed(1)} MB used${total?` of about ${total.toFixed(0)} MB available to this site`:''} · ${audio.toFixed(1)} MB of stored audio`},
 privacy:{title:'Your sound stays here.',intro:'No account, ads or analytics. FretSync has no server that receives your songs or sound.',items:['Used only when you ask, by the tuner and by strumming and chord-change listening in Explore. Sound is checked on this device, not recorded or uploaded.','A song you add is copied into this browser or app, recording included, so it opens again. “Remove from this device” deletes that copy. Its notes and loops stay, as does any audio saved by “Keep song audio”.','In a browser, the built app saves its own files and pitch model so it can work offline. You choose when to apply an update.','Clearing browser or app data removes everything. A backup keeps settings, notes and loops, but not the copies in “Your songs”. Keep your original files.'],licences:'Third-party licences & source',local:'In the Android app, the phone’s automatic backup of app data is switched off.'},
 offline:{inApp:'Works without internet',preparing:'Preparing offline files…',ready:'Ready to use offline',error:'Offline files are not ready. Check your connection and try again.',unsupported:'Offline installation is unavailable in this browser.',retry:'Retry offline setup',update:'An update is ready',apply:'Stop audio & apply update',install:'Install app',installHelp:'How to install',manual:'To install: use your browser’s Install app command. On iPhone or iPad, choose Share → Add to Home Screen.',checking:'Checking offline files…'},
 common:{skip:'Skip to main content',back:'Back to home',saved:'Saved',error:'Something could not finish. Your previous saved data is kept.',sessionOnly:'Browser storage is unavailable. New changes will only last until you close this page.',sessionSettings:'Applied for this session',storageError:'Saved data is unavailable. Check browser storage permissions and keep a downloaded backup.',stop:'Stop all sound',guitar:'Your guitar',reference:'Reference A',close:'Close',learnLoading:'Opening your song studio…',missingAudio:'Load the original file again to hear the recording. Your notes, fixes and loop points are still here.',boot:(ms:number)=>`Home ready in ${ms.toFixed(0)} ms`,noStage2:'Explore scales, chord fingerings, arpeggios and keys.'}
};

export const learnCopy={
m002: "<div class=\"extra\"><label>Min length <input id=\"minlength\" type=\"range\" min=\"20\" max=\"300\" step=\"10\" value=\"60\"> <span id=\"minvalue\">60 ms</span></label></div>",
m007: "Cancel the current note search before re-checking.",
m008: "Speed-up methods reset. The next uncached track will check them again.",
m010: (p0:unknown,p1:unknown,p2:unknown)=>"A "+String(p0)+" s, B "+String(p1)+" s, length "+String(p2)+" s",
m011: "Press R to reject a pass. Progress counts completed loops.",
m012: (p0:unknown)=>""+String(p0)+"%",
m013: (p0:unknown,p1:unknown,p2:unknown,p3:unknown)=>""+String(p0)+"%, "+String(p1)+"/"+String(p2)+" passes, "+String(p3)+". R to retry",
m014: (p0:unknown)=>""+String(p0)+" NOTES MAPPED",
m015: (p0:unknown,p1:unknown)=>""+String(p0)+" detected, "+String(p1)+" mapped. Click a step note to move it. Delete removes",
m016: "Ready · cache unavailable",
m017: "Enable trainer",
m018: "Preparing audio",
m019: (p0:unknown)=>""+String(p0)+" MB, audio stays on this device",
m020: "Decoding audio",
m021: (p0:unknown)=>"Ready, cached result, "+String(p0)+" s total",
m022: "Transcribing on your device",
m023: (p0:unknown,p1:unknown)=>"Transcribing "+String(p0)+"% · "+String(p1)+"",
m024: (p0:unknown,p1:unknown)=>""+String(p0)+", "+String(p1)+"",
m025: (p0:unknown,p1:unknown,p2:unknown)=>"Ready, "+String(p0)+", "+String(p1)+" s search, "+String(p2)+" s total",
m026: "No notes at this confidence. Try a lower threshold.",
m027: "Transcription cancelled. Re-import to retry.",
m028: "Enable trainer",
m029: (p0:unknown)=>""+String(p0)+"%",
m030: (p0:unknown)=>""+String(p0)+" ms",
m031: "Enable trainer",
m032: "Trainer paused.",
m033: "Import a track to start the trainer.",
m034: "Pause trainer",
m035: (p0:unknown,p1:unknown,p2:unknown)=>""+String(p0)+" · string "+String(p1)+", fret "+String(p2)+" · saved",
m036: "No alternate playable position for this chord.",
m037: "<div class=\"looptools\"><button id=\"clear-test-cache\">Clear cached test track only</button><button id=\"clear-methods\">Clear backend preferences</button><output id=\"diagnostic-status\">Startup timing checks</output></div>",
m038: "Backend preferences cleared",
m039: "Only the generated test track cache was cleared"
};

export const songCopy={previousKept:'Your previous song is still loaded.',missingEntry:'That song is no longer in your saved library.',wrongRecording:'The stored audio does not match this song. Load the original recording again.',noLoop:'Import audio to set a loop',note:(name:string,string:number,fret:number)=>`${name}, string ${string}, fret ${fret}`,move:'Try another string',remove:'Remove this note',missing:'Load the original file again to hear the recording. Your notes, fixes and loop points are kept.',unsupported:(extension:string)=>`This browser cannot read .${extension} audio. Try a WAV or MP3 version.`,searchError:'The note search could not finish. Try Re-check speed-up methods or a shorter recording. Your file stays on this device.',custom:'Custom',empty:'No note selected',demoError:'The test recording could not open. Try importing a WAV or MP3 file.',idle:'Import a recording to begin.',preparedNeedsRecording:'That is a prepared notes file. Choose the recording it belongs to as well, or drop both together, so FretSync has something to play.',preparedUnreadable:'This file could not be read as a FretSync notes file. Nothing was changed.',ownNotesNeedRecording:'To go back to FretSync\'s own notes, choose the original recording again first.',libraryHeading:'Your songs',libraryTab:'tab',libraryNoTab:'no tab yet',libraryOpening:(title:string)=>`Opening ${title}…`,chooseAnotherSong:'Choose another song',
 libraryRemoveYes:'Remove',libraryRemoveNo:'Keep it',
 appSaveTiming:'Save timing on this device',
 appTimingSaved:'Saved on this device. This song will keep the tab lined up this way.',
 appTimingNotSaved:'The timing could not be saved on this device.',
 appNotKept:'This song could not be kept on this device. It plays now, but you will need to choose it again next time.',
 appNoSpace:'Not enough space on this device to keep this song. It plays now, but you will need to choose it again next time.',
 appRemove:'Remove from this device',
 libraryRemoveFailed:'That song could not be removed. Try again.',
 appRemoveAsk:(title:string)=>`Remove ${title} from this device? Your original files are not touched.`,
 appUsage:(count:number,size:string)=>`Kept on this device: ${count} ${count===1?'song':'songs'}, ${size}.`,
 appRemoved:(title:string)=>`${title} was removed from this device.`};

/** Words used when a tab is lined up with a recording. */
/** Words for "Add a tab file". */
export const tabFileCopy={
 wrongFiles:'Choose one recording and one Guitar Pro file (.gp3, .gp4, .gp5, .gpx or .gp).',
 nowTab:'Now press Add a tab file again and choose the Guitar Pro file.',
 nowRecording:'Now press Add a tab file again and choose the recording.',
 reading:'Reading the tab file…',
 tooBig:'That tab file is larger than 5 MB, so FretSync did not use it.',
 unreadableTab:'FretSync could not read that tab file.',
 unreadableRecording:'FretSync could not read that recording.',
 noGuitar:'That tab file has no six-string guitar part FretSync can use.',
 from:(tab:string,recording:string)=>`${tab}. Choose the guitar part to line up with ${recording}.`,
 use:'Use this part',
 choosePart:'Choose one of the parts in the list.',
 replaceButton:'Replace the tab',
 replaceWarning:'This song already has a tab. Using this part replaces it on this device. Press Replace the tab to go ahead, or Close to keep the one you have.',
 readingRecording:'Reading the recording…',
 lining:'Lining the tab up with your recording. This can take a while…',
 liningPercent:(percent:number)=>`Lining the tab up with your recording… ${percent}%`,
 cancelled:'Cancelled. Nothing was saved.',
 lineUpFailed:'FretSync could not line that part up with this recording. Nothing was saved.',
 noNotes:"None of that part's notes fit this recording. Nothing was saved.",
 untitled:'Song'
};

export const findTabCopy={
 notLinedUpWarning:'Timing not lined up yet, use Timing',
 notLinedUpSummary:(count:number)=>`${count.toLocaleString('en-US')} notes placed at the tab's own times. They are not lined up with your recording yet.`,
 linedUpSummary:(count:number)=>`${count.toLocaleString('en-US')} notes lined up with your recording.`,
 confidence:(value:string)=>` Confidence ${value} out of 1.`,
 uncheckedStretches:(spans:string)=>`The timing could not be checked in these stretches: ${spans}.`,
 roughGuess:'The line-up is a rough guess in places, so check it by ear.',
 nothingChecked:'Nothing independent could check the line-up, so use Timing if it sounds off.',
 offNeck:(count:number)=>` ${count} ${count===1?'note was':'notes were'} left out because they are off the guitar neck.`
};

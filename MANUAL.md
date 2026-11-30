# FretSync manual

How to start the app is in [README.md](README.md).

## Getting around

On first opening, choose **Get started** or **Try the example song**. The menu button (top left) opens **Home**, **Song**, **Tuner**, **Metronome**, **Explore**, **Memory game**, **Jam tracks**, **Your guitar**, **Saved songs & backup** and **Privacy**. The Night/Day button changes the colours.

**Your guitar** sets handedness, tuning (including custom), capo (0 to 12), reference A (432 to 446 Hz) and fret numbering. A song remembers its own tuning and capo.

## Adding songs

- **Add a song** or **Choose a recording:** pick a recording. You can also drop it on the Song screen.
- **Add a tab file:** pick a recording and a Guitar Pro file, then the guitar part. The tab's tuning and capo come with it.
- **Prepared notes:** a `.fretsync-notes.json` file made for the recording can be picked or dropped together with it. Limits: 10 MB and 50,000 notes.
- **Let FretSync guess the notes:** for a recording with no tab. Expect mistakes, especially with a full band.

Songs you add are listed in **Your songs** with their recording. **Remove from this device** deletes that copy (not for the song that is open). Your original files are not touched.

## Practising

The bottom bar has back to loop start, Play, Loop, and slower or faster in steps of 5%.

**More** holds:

- **Show:** Lead line, Lead and chords, or Everything.
- **Zoom:** a wider or closer tab.
- **Step through notes:** one note at a time. You can move a note to another string or remove it. There is no undo for this.
- **Set A** and **Set B:** the ends of the loop.
- **Timing:** nudge the whole tab earlier or later, or tap along. For a song in Your songs, **Save timing on this device** keeps it with the song.
- **What the marks mean:** the tab symbols.
- **Practice settings:** speed (40% to 120%), count-in, detail, tuning, preferred position, **Bars** (numbered bars and looping by bar), **Loop controls** and the **Speed trainer** (raises the speed after a set number of loops).

Keys: Space plays or pauses (or steps), left and right arrows step through notes, A and B set the loop, T taps timing, R rejects a speed-trainer pass, Delete removes a note while stepping. Keys are ignored while a field is selected, and most are ignored while a button is.

The fingering shown for guessed notes is a suggestion. Trust your ears.

## The other tools

- **Tuner:** choose **Use microphone** and allow access. Pick the string automatically or by hand, or play a reference string.
- **Metronome:** 30 to 260 BPM, several time signatures, tap tempo, accents and a speed builder.
- **Explore:** Scales, Chords, Arpeggios, Lead patterns, Technique and Key helper.
- **Memory game:** Study, Memorise, Test and Progress.
- **Jam tracks:** choose a style, key, chords and tempo, and play along. Drums, bass and chords can be muted.

Microphone features have not been proven with a real guitar.

## Offline use

With `npm start`, wait for **Ready to use offline** at the bottom of the menu. After that the page can reload without the server. Where the browser offers it, an **Install app** button appears there.

## Backups

In **Saved songs & backup**, choose **Save backup file**. A backup holds settings, practice progress, notes and loops. **Include stored audio** adds only audio saved by the **Keep song audio on this device** setting. It does not include the copies in **Your songs**, so keep your recordings and tab files.

To restore, choose the file, then **Merge** (adds what is missing) or **Replace** (the last replacement can be undone). The limit is 200 MB. A restored song does not reappear in Your songs: open it from **Saved songs & backup**, or pick the original recording again.

Browser storage can be cleared or lost.

## If something goes wrong

- **A file will not open:** try a WAV or MP3 version of the recording.
- **The tab is out of step:** use **Timing**.
- **No sound:** check the volume, and wait for the count-in.
- **Note guessing is slow or fails:** try a shorter recording, or open **Practice settings**, then **Details**, then **Re-check speed-up methods**.

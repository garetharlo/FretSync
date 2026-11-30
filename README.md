# FretSync

A guitar practice app that runs in your browser. Load a recording, see the notes on a guitar neck, slow it down and loop the hard part. It also has a tuner, a metronome, scale and chord explorers, a fretboard memory game and jam tracks. There is no account, and it does not upload your songs or sound.

**Try it online:** https://garetharlo.github.io/FretSync/

Shared as it is. It was built with AI helpers and is not actively maintained.

![The built-in example: tab lane above the guitar neck](docs/screenshots/song.png)

| Home | Explore |
| --- | --- |
| ![Home screen](docs/screenshots/home.png) | ![Scales on the neck](docs/screenshots/explore.png) |

## Run it from source

You need [Node.js](https://nodejs.org/) 22.12 or newer. In the FretSync folder:

```sh
npm install
npm start
```

`npm start` builds the app and serves it at <http://127.0.0.1:5173/> on your own computer. It stops with an error if that port is already in use. Opening `index.html` directly does not work.

Songs and settings are stored by the browser for that address, so use the same browser and address next time.

## Try the example

Choose **Try a first song** on the Home screen, then press Play. It is a short made-up tune with its tab.

## Use your own song

You need a recording and a Guitar Pro file of the same song.

1. Open **Song** and choose **Add a tab file**. After a song is already open, the button is in **Song list**.
2. Select both files together, or one and then the other.
3. Choose the guitar part, then **Use this part**. The app lines the tab up with the recording.
4. If the tab is early or late, open **More**, then **Timing**.

With only a recording, use **Add a song**, then **Let FretSync guess the notes**. When a song is already open, **Add a song** is under **More**. The guess is rough, and works best on a solo guitar.

More in [the manual](MANUAL.md).

## Known limits

- **Browsers and systems:** checked only with Playwright's headless Chromium on Windows. Other browsers, macOS, Linux and phones are untested.
- **Android:** an Android project is included, but this copy has not been built or tried on a device. Saving a backup file may not work inside the Android app.
- **Microphone:** the tuner and listening features have not been proven with a real guitar.
- **Files:** only made-up test files have been tried. Tab files can be `.gp3`, `.gp4`, `.gp5`, `.gpx` or `.gp` (up to 5 MB); only `.gp5` and `.gp` have been tested. Recordings have only been tested as WAV; whether MP3 and other formats open depends on your browser.
- **Six strings only:** other parts in a tab file cannot be chosen.
- **Line-up:** it can be seconds out. Check by ear.
- **Backups** keep settings, notes and loops, but not the recordings and tab files listed in "Your songs". Keep your originals.

## For developers

```sh
npm test
npm run build
npm run dev
```

`npm run dev` is the development server; it does not set up offline use. `npm run check:layout` checks screen layouts and first needs `npx playwright install chromium --only-shell`.

## Licence

FretSync's own code is under the [MIT licence](LICENSE). Bundled parts keep their own licences, including MPL-2.0, Apache-2.0, MIT and the SIL Open Font License; see [LICENSES.md](LICENSES.md).

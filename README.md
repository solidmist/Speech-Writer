# Speech Writer

Records your speech in English (US), Français or اردو and transcribes it live in the browser. You can switch language in the middle of a recording, then download the transcript as `transcript.txt` and the voice recording as `recording.mp3`.

Everything runs in the browser. There is no backend, and your audio is kept in memory only and never uploaded by the app. (Chrome and Edge's live transcription sends audio to the browser vendor's speech service; Improve transcript runs entirely on your device.)

## Browser support

Transcription uses the browser's Web Speech API, so it works best in Chrome and Edge. Whether a language (notably Urdu) is recognised depends on the browser's own speech engine. In Chrome and Edge the audio is sent to the browser vendor's speech service for recognition. If a browser can't transcribe a language, the app says so instead of failing silently. The microphone needs permission the first time you press Record.

## Using it

1. Pick a language and press **Record**. Allow the microphone when asked.
2. Press **Pause** whenever you like, or change language while recording.
3. When paused, use **Download .txt** for the transcript or **Download audio** for the MP3.
4. If the live words look wrong, press **Improve transcript** while paused. It re-transcribes the recording with a more accurate model that runs in your browser, using the language you had selected at each point. The first time it downloads the model (about 0.8 GB with a graphics chip, smaller without one); after that it is kept. The improved version is kept, so **Show original** and **Show improved** switch between the two instantly.
4. **Restart** and **Discard** delete the transcript and audio and release the microphone.

## Hosting

Pushes to `main` are published to GitHub Pages by `.github/workflows/deploy.yml` (Settings → Pages → Source: GitHub Actions). The microphone only works on secure (HTTPS) pages, which Pages provides.

## Development

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # type-check and production build
npm run lint
npm test          # Node's built-in test runner
npm run preview   # serve dist/
```

React 19, TypeScript and Vite, with plain CSS driven by design tokens. See `CLAUDE.md` for the architecture and the Figma source of truth.

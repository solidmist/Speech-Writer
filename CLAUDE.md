# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Speech Writer: a single-page React 19 + TypeScript + Vite app that records speech in English (US), Français or اردو and transcribes it live in the browser. There is no backend. Styling is plain CSS (no Tailwind or CSS-in-JS).

## Commands

```bash
npm run dev       # Vite dev server (http://localhost:5173)
npm run build     # tsc -b && vite build; the type-check is part of the build
npm run lint      # eslint .
npm test          # node --test "src/**/*.test.ts" (Node's built-in runner, no framework)
npm run preview   # serve dist/ (default port 4173)
```

Run one test file with `node --test src/speech/SpeechSession.test.ts`, or one test by name with `--test-name-pattern="<substring>"`. Tests are plain `.ts` files run directly by Node's type stripping (so relative imports in code they touch need explicit `.ts` extensions, and neither they nor that code may use parameter properties, enums or other non-erasable syntax), and are excluded from the app's `tsc` project in `tsconfig.app.json`.

`vite preview` takes a per-project lock, so a second instance fails with "Found another Vite preview process" until the first is stopped. Stopping the background task does not always kill the child `node` process; find it by command line and stop that PID rather than killing all `node.exe`.

## Deployment

`.github/workflows/deploy.yml` lints, tests, builds and publishes `dist/` to GitHub Pages on every push to `main` (and by hand from the Actions tab). Pages serves the site under `/Speech-Writer/`, so the workflow builds with `VITE_BASE=/Speech-Writer/`, which `vite.config.ts` reads as `base` (default `/`). To try a Pages-style build locally on Git Bash, run it with `MSYS_NO_PATHCONV=1`, otherwise the shell rewrites the value into a Windows path. The repo's Pages source must be set to "GitHub Actions" in Settings.

## Design source of truth

The UI is implemented from a Figma file ("Speech Writer (Copy)", file key `Mr0F9TAfvwE4G4zJfixlko`): the design system is on node `2006:5` and the 12 screens (desktop 1440 / tablet 834 / mobile 390, each in Ready / Recording / Paused / Discard states) are on node `15:5`. When changing UI, compare against those nodes rather than guessing, and keep to the tokens below instead of raw values.

## Architecture

**Tokens → everything else.** `src/styles/tokens.css` holds all design tokens as CSS variables (`--color-*`, `--space-*`, `--radius-*`, `--size-*`, `--border-width-*`) and the Figma text styles as classes (`.text-label-caption`, `.text-display-timer-l`, …). Variable names mirror the Figma variable paths with `/` turned into `-` (`color/bg/surface` → `--color-bg-surface`). It is imported in `src/main.tsx` before `index.css`. Component CSS must use these variables, never hard-coded hex or pixel values. Fonts are self-hosted through `@fontsource-variable/*` (imported in `main.tsx`), so the family names in tokens are `'Inter Variable'` and `'Noto Nastaliq Urdu Variable'`.

**One responsive app, not three layouts.** `App.tsx` renders one DOM tree. `App.css` re-places the same elements with CSS grid per breakpoint (desktop: control column plus transcript; tablet and mobile: session, transcript, then a bottom control bar). Some choices CSS cannot express, such as which text style or component size to use, come from `useBreakpoint()`. The breakpoints (mobile ≤ 639px, desktop ≥ 1024px) are defined twice and must stay in sync: the media queries in `App.css` and the constants in `src/hooks/useBreakpoint.ts`.

**State lives in `App.tsx`.** A `status` of `'ready' | 'recording' | 'paused'` drives the status dot, timer colour, record button label and icon, which controls are enabled (Restart and Discard are disabled while `ready`; Download is enabled only when not recording and the transcript has words), and the timer interval. `StatusIndicator` exports the `SessionStatus` type that `RecordButton` and `App` share.

**Speech recognition** is `src/speech/SpeechSession.ts`, a framework-free class around the browser Web Speech API (typed locally because it is not reliably in the TS DOM lib). `src/hooks/useSpeechRecognition.ts` is only the React binding. The class exists because the API needs careful handling, all covered by `SpeechSession.test.ts` against a fake engine:
- Continuous sessions end on their own after silence, so it restarts them while listening.
- `lang` is read only at `start()`. `setLangs()` therefore switches language mid-recording by stopping the running instance, **waiting for its `end`** (aborting after 1.5s if it never comes), then starting a fresh instance. Never run two instances at once. The transcript is kept, and a trailing result from the old instance is still appended.
- On-device recognition (Chrome/Edge 139+, `SpeechRecognition.available/install` and `processLocally`) is used per language code, only once `available()` reports the pack as installed. `launch()` reads a synchronous cache filled by background `available()` probes, so `start()` stays synchronous. A `'downloadable'` pack is installed from `start()` (a user gesture) and takes effect at the next instance start. If the local engine reports `language-not-supported`, that code falls back to the cloud engine without advancing through `speechCodes`. Which languages are on-device depends on the browser; headless Edge 159 reported only English as downloadable and French/Urdu as unavailable.
- Failures are silent `error` events. They are classified into `SpeechErrorKind` and reported through `onFatal` (mapped to user text in `describeSpeechError.ts` and shown as a notice in the transcript panel, with `App` dropping from recording to paused). Persistent failures cannot loop: three instances in a row that end within 1s with no result give up as `'stopped'`.
- `language-not-supported` advances through the language's `speechCodes` (Urdu tries `ur-PK`, `ur-IN`, then `ur`) before giving up. `languages.ts` arrays must stay module-level constants, because the hook treats a new array identity as a language change.
- `start()` returns false when listening cannot begin (no engine, engine refuses). `App` then stays out of the recording state.

**Audio recording** is `src/audio/AudioRecorder.ts` (framework-free, injected deps, tested with fakes), bound by `src/hooks/useAudioRecorder.ts`. It runs alongside speech recognition for the whole session and is what the "Download audio" button saves. Points that are easy to get wrong:
- One `MediaRecorder` is **paused and resumed**, never stopped and recreated: separately recorded WebM/MP4 segments cannot be concatenated into one playable file. The microphone stream therefore stays open while paused and is released only by `reset()` (Restart, Discard, unmount).
- Language switches do not touch it, so one recording spans all languages.
- `pause()` before the permission prompt resolves still works (`wanted` flag), and `reset()` during a prompt releases the late stream (`generation` counter).
- `snapshot()` flushes the recorder with `requestData()` before building the Blob, so a download straight after pausing is complete.
- The recorder captures WebM/Opus (Safari: MP4); `convertToMp3.ts` decodes it with `OfflineAudioContext` (16 kHz mono) and `encodeMp3.ts` encodes MP3 with `@breezystack/lamejs`, loaded on demand, when the user downloads. The raw recording is saved instead if conversion fails. MP3 avoids the unknown-duration problem of MediaRecorder WebM.
- If audio cannot start, `App` keeps transcribing and shows a notice, which never overrides a speech error. Audio is memory-only and is never uploaded.

**Improve transcript** (`src/transcribe/`) re-transcribes the finished recording with Whisper, because the live Web Speech result keeps changing and is weak in some languages. Points that are easy to get wrong:
- Runs in `whisper.worker.ts` via `@huggingface/transformers`, driven by `TranscriptImprover` (framework-free, injected worker, tested with a fake) and `whisperCore.ts` (injected model loader, tested). With WebGPU it uses `whisper-large-v3-turbo` (fp16 encoder, q4 decoder, roughly 0.8 GB, cached by the browser after the first download); without it, `whisper-small` q8 on wasm, and the user is told Urdu may suffer. The worker is kept between runs so the model stays loaded, and terminated on cancel.
- One recording can span several languages, so `LanguageTimeline` records which language was selected at which moment of *recorded* time (paused time excluded, clock started only once the audio recorder has actually begun), `splitByLanguage` cuts the decoded 16 kHz audio there, and each part is transcribed with its own Whisper `language`. Parts under 0.3 s and near-silent parts are skipped, since Whisper invents words for them.
- The result is kept in `improved` and shown in place of the live transcript while `showImproved` is true; the strip toggles between "Show original" and "Show improved" without rerunning the model. Resuming recording (the live transcript then grows past the improved copy), Restart and Discard drop it and cancel any run in flight (`improveRun` token guards late results).
- Tested for real in Node (`whisper-small` on spoken English) and in headless Edge through the worker (download, progress, result); accuracy on real Urdu and French speech has not been measured.

**Icons are masks, not images.** The SVGs in `src/assets/icons/` are Figma exports with `stroke="black"` hard-coded. `Icon` (`src/components/Icon/`) paints them with CSS `mask-image` and `background-color: currentColor`, so an icon takes the surrounding text colour. Do not switch these to `<img>`, or icons on black buttons become invisible. To add an icon, drop the SVG in `src/assets/icons/` and register it in the `icons` map in `Icon.tsx`.

**Language picker** (`LanguageSelect`) is a custom select-only combobox (button `role="combobox"` plus a `listbox`), built to the Figma "Language Menu". Focus stays on the button and the highlighted option is exposed with `aria-activedescendant`. Key handling lives in `menuNavigation.ts` so it is unit-tested; outside clicks close it. It is not a native `<select>`, so test it by clicking or with the keyboard rather than setting `.value`.

**Discard confirmation** uses a native `<dialog>` with `showModal()` (`DiscardDialog`). The scrim is the `::backdrop`, and Escape is routed through `onCancel` so React state stays the single owner of open/closed.

## Conventions

- Each component is a folder with `Name.tsx` and `Name.css`, using BEM-style class names (`.record-button__circle`, `.button--primary`).
- `react-refresh/only-export-components` is enforced: a component file may export only components. Put shared constants, types and helpers in a separate file (as with `languages.ts`).
- Deliberate deviations from the Figma file: icons use the label colour (the Figma icons are black even on black buttons), primary and secondary Buttons share a height (the secondary is 2px taller in Figma because of its border), and focus rings were added. The Figma file now documents the additions that started in code: a `Show notice` / `Notice text` property on the Transcript Panel (examples: `Desktop / 05 Notice`, `Mobile / 05 Notice`), `State=Focus` variants for Button, Control Button and Record Button, a `Language Select / Focus` component, the second Download button, and short "Text"/"Audio" labels on mobile. The Improve transcript strip is a `Show improve bar` / `Improve text` property on the Transcript Panel, with examples `Desktop / 06 Improve`, `07 Improving`, `08 Improved` and `Mobile / 06 Improve`, `08 Improved`.

## Testing UI changes

Whether a given browser's engine recognises a language (notably Urdu) can only be confirmed in that browser with a real microphone. To check UI states in a headless browser, serve a build with `vite preview` and stub `window.SpeechRecognition` on a copy of `dist/index.html`. Audio can be tested for real: launch Edge/Chrome with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`, which gives a working `MediaRecorder` and a fake microphone. In that mode `--virtual-time-budget` never settles, so drive the browser in real time over the DevTools protocol (Node 24 has a global `WebSocket`) instead of using `--screenshot`. Headless Chrome and Edge will not go narrower than about 500px, so check the mobile layout inside a 390px-wide `<iframe>`. Clicks that must happen in sequence need a delay between them, because React has not re-rendered yet when two clicks are dispatched in the same tick.

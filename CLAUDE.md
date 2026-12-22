# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Speech Writer: a single-page React 19 + TypeScript + Vite app that records speech in English (US), Français or اردو and transcribes it live in the browser. There is no backend. Styling is plain CSS (no Tailwind or CSS-in-JS).

## Commands

```bash
npm run dev       # Vite dev server (http://localhost:5173)
npm run build     # tsc -b && vite build; the type-check is part of the build
npm run lint      # eslint .
npm run preview   # serve dist/ (default port 4173)
```

There is no test runner configured. `vite preview` takes a per-project lock, so a second instance fails with "Found another Vite preview process" until the first is stopped.

## Design source of truth

The UI is implemented from a Figma file ("Speech Writer (Copy)", file key `Mr0F9TAfvwE4G4zJfixlko`): the design system is on node `2006:5` and the 12 screens (desktop 1440 / tablet 834 / mobile 390, each in Ready / Recording / Paused / Discard states) are on node `15:5`. When changing UI, compare against those nodes rather than guessing, and keep to the tokens below instead of raw values.

## Architecture

**Tokens → everything else.** `src/styles/tokens.css` holds all design tokens as CSS variables (`--color-*`, `--space-*`, `--radius-*`, `--size-*`, `--border-width-*`) and the Figma text styles as classes (`.text-label-caption`, `.text-display-timer-l`, …). Variable names mirror the Figma variable paths with `/` turned into `-` (`color/bg/surface` → `--color-bg-surface`). It is imported in `src/main.tsx` before `index.css`. Component CSS must use these variables, never hard-coded hex or pixel values. Fonts are self-hosted through `@fontsource-variable/*` (imported in `main.tsx`), so the family names in tokens are `'Inter Variable'` and `'Noto Nastaliq Urdu Variable'`.

**One responsive app, not three layouts.** `App.tsx` renders one DOM tree. `App.css` re-places the same elements with CSS grid per breakpoint (desktop: control column plus transcript; tablet and mobile: session, transcript, then a bottom control bar). Some choices CSS cannot express, such as which text style or component size to use, come from `useBreakpoint()`. The breakpoints (mobile ≤ 639px, desktop ≥ 1024px) are defined twice and must stay in sync: the media queries in `App.css` and the constants in `src/hooks/useBreakpoint.ts`.

**State lives in `App.tsx`.** A `status` of `'ready' | 'recording' | 'paused'` drives the status dot, timer colour, record button label and icon, which controls are enabled (Restart and Discard are disabled while `ready`; Download is enabled only when not recording and the transcript has words), and the timer interval. `StatusIndicator` exports the `SessionStatus` type that `RecordButton` and `App` share.

**Speech recognition** is isolated in `src/hooks/useSpeechRecognition.ts`. It wraps the browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`), typed locally because it is not reliably in the TS DOM lib. It re-starts itself on `onend` while recording (browsers end continuous sessions after silence). `stop()` keeps the transcript and `reset()` clears it. In browsers without the API (Firefox) `start()` does nothing, so the timer runs but no words appear. The language comes from `src/components/LanguageSelect/languages.ts` (`speechCode` is the BCP 47 tag).

**Icons are masks, not images.** The SVGs in `src/assets/icons/` are Figma exports with `stroke="black"` hard-coded. `Icon` (`src/components/Icon/`) paints them with CSS `mask-image` and `background-color: currentColor`, so an icon takes the surrounding text colour. Do not switch these to `<img>`, or icons on black buttons become invisible. To add an icon, drop the SVG in `src/assets/icons/` and register it in the `icons` map in `Icon.tsx`.

**Discard confirmation** uses a native `<dialog>` with `showModal()` (`DiscardDialog`). The scrim is the `::backdrop`, and Escape is routed through `onCancel` so React state stays the single owner of open/closed.

## Conventions

- Each component is a folder with `Name.tsx` and `Name.css`, using BEM-style class names (`.record-button__circle`, `.button--primary`).
- `react-refresh/only-export-components` is enforced: a component file may export only components. Put shared constants, types and helpers in a separate file (as with `languages.ts`).
- Deliberate deviations from the Figma file: icons use the label colour (the Figma icons are black even on black buttons), primary and secondary Buttons share a height (the secondary is 2px taller in Figma because of its border), and focus rings were added.

## Testing UI changes

The mic cannot be exercised headlessly. To check states in a headless browser, serve a build with `vite preview` and stub `window.SpeechRecognition` on a copy of `dist/index.html`. Headless Chrome and Edge will not go narrower than about 500px, so check the mobile layout inside a 390px-wide `<iframe>`. Clicks that must happen in sequence need a delay between them, because React has not re-rendered yet when two clicks are dispatched in the same tick.

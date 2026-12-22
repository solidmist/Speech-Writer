import { useSyncExternalStore } from 'react'

export type Breakpoint = 'mobile' | 'tablet' | 'desktop'

// Keep in sync with the media queries in App.css (Figma frames: 390 / 834 / 1440).
const MOBILE = '(max-width: 639px)'
const DESKTOP = '(min-width: 1024px)'

function subscribe(onChange: () => void) {
  const queries = [window.matchMedia(MOBILE), window.matchMedia(DESKTOP)]
  queries.forEach((query) => query.addEventListener('change', onChange))
  return () => queries.forEach((query) => query.removeEventListener('change', onChange))
}

function getSnapshot(): Breakpoint {
  if (window.matchMedia(MOBILE).matches) return 'mobile'
  if (window.matchMedia(DESKTOP).matches) return 'desktop'
  return 'tablet'
}

/** Breakpoint used for choices CSS alone cannot express, such as which text style to apply. */
export function useBreakpoint(): Breakpoint {
  return useSyncExternalStore(subscribe, getSnapshot, () => 'desktop')
}

/** Keyboard handling for the language menu, kept separate so it can be tested. */

export type MenuAction =
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'move'; index: number }
  | { type: 'choose'; index: number }
  | null

/**
 * What a key press does, following the WAI-ARIA select-only combobox pattern.
 * `active` is the highlighted option.
 */
export function actionForKey(
  key: string,
  open: boolean,
  active: number,
  count: number,
): MenuAction {
  if (count === 0) return null
  const last = count - 1

  if (!open) {
    if (key === 'Enter' || key === ' ' || key === 'ArrowDown' || key === 'ArrowUp') return { type: 'open' }
    // Closed menus step through the options directly, like a native select.
    if (key === 'Home') return { type: 'choose', index: 0 }
    if (key === 'End') return { type: 'choose', index: last }
    return null
  }

  switch (key) {
    case 'ArrowDown':
      return { type: 'move', index: Math.min(active + 1, last) }
    case 'ArrowUp':
      return { type: 'move', index: Math.max(active - 1, 0) }
    case 'Home':
      return { type: 'move', index: 0 }
    case 'End':
      return { type: 'move', index: last }
    case 'Enter':
    case ' ':
      return { type: 'choose', index: active }
    case 'Escape':
    case 'Tab':
      return { type: 'close' }
    default:
      return null
  }
}

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { actionForKey } from './menuNavigation.ts'

describe('actionForKey', () => {
  it('opens a closed menu with Enter, Space and the arrows', () => {
    for (const key of ['Enter', ' ', 'ArrowDown', 'ArrowUp']) {
      assert.deepEqual(actionForKey(key, false, 0, 3), { type: 'open' })
    }
  })

  it('ignores other keys while closed', () => {
    assert.equal(actionForKey('a', false, 0, 3), null)
    assert.equal(actionForKey('Escape', false, 0, 3), null)
  })

  it('moves through options without wrapping', () => {
    assert.deepEqual(actionForKey('ArrowDown', true, 0, 3), { type: 'move', index: 1 })
    assert.deepEqual(actionForKey('ArrowDown', true, 2, 3), { type: 'move', index: 2 })
    assert.deepEqual(actionForKey('ArrowUp', true, 1, 3), { type: 'move', index: 0 })
    assert.deepEqual(actionForKey('ArrowUp', true, 0, 3), { type: 'move', index: 0 })
  })

  it('jumps to the first and last option', () => {
    assert.deepEqual(actionForKey('Home', true, 2, 3), { type: 'move', index: 0 })
    assert.deepEqual(actionForKey('End', true, 0, 3), { type: 'move', index: 2 })
  })

  it('chooses the highlighted option with Enter or Space', () => {
    assert.deepEqual(actionForKey('Enter', true, 1, 3), { type: 'choose', index: 1 })
    assert.deepEqual(actionForKey(' ', true, 2, 3), { type: 'choose', index: 2 })
  })

  it('closes with Escape or Tab without choosing', () => {
    assert.deepEqual(actionForKey('Escape', true, 1, 3), { type: 'close' })
    assert.deepEqual(actionForKey('Tab', true, 1, 3), { type: 'close' })
  })

  it('does nothing without options', () => {
    assert.equal(actionForKey('ArrowDown', true, 0, 0), null)
  })
})

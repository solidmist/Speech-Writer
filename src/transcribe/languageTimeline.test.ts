import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LanguageTimeline } from './languageTimeline.ts'
import { splitByLanguage } from './splitAudio.ts'
import { createDownloadTracker } from './downloadProgress.ts'

describe('LanguageTimeline', () => {
  it('covers a single-language recording with one span', () => {
    const t = new LanguageTimeline('en')
    t.resume(0)
    t.pause(10_000)
    assert.deepEqual(t.spans(10), [{ code: 'en', from: 0, to: 10 }])
  })

  it('splits where the language changed while recording', () => {
    const t = new LanguageTimeline('en')
    t.resume(0)
    t.setLanguage('fr', 4000)
    t.setLanguage('ur', 7000)
    t.pause(10_000)
    assert.deepEqual(t.spans(10), [
      { code: 'en', from: 0, to: 4 },
      { code: 'fr', from: 4, to: 7 },
      { code: 'ur', from: 7, to: 10 },
    ])
  })

  it('does not count time spent paused', () => {
    const t = new LanguageTimeline('en')
    t.resume(0)
    t.pause(3000)
    t.setLanguage('fr', 60_000) // changed while paused: applies at 3 s of audio
    t.resume(120_000)
    t.pause(125_000)
    assert.equal(t.elapsed(999_999), 8)
    assert.deepEqual(t.spans(8), [
      { code: 'en', from: 0, to: 3 },
      { code: 'fr', from: 3, to: 8 },
    ])
  })

  it('uses the last language picked before recording started', () => {
    const t = new LanguageTimeline('en')
    t.setLanguage('fr', 500)
    t.setLanguage('ur', 900)
    t.resume(1000)
    t.pause(6000)
    assert.deepEqual(t.spans(5), [{ code: 'ur', from: 0, to: 5 }])
  })

  it('ignores picking the language that is already selected', () => {
    const t = new LanguageTimeline('en')
    t.resume(0)
    t.setLanguage('en', 2000)
    assert.deepEqual(t.spans(5), [{ code: 'en', from: 0, to: 5 }])
  })

  it('merges a switch away and back that happened in the same instant', () => {
    const t = new LanguageTimeline('en')
    t.resume(0)
    t.setLanguage('fr', 2000)
    t.setLanguage('en', 2000)
    assert.deepEqual(t.spans(5), [{ code: 'en', from: 0, to: 5 }])
  })

  it('fits the spans to the real audio length', () => {
    const t = new LanguageTimeline('en')
    t.resume(0)
    t.setLanguage('fr', 8000)
    t.pause(10_000)
    // The decoded audio came out a little shorter than the wall clock.
    assert.deepEqual(t.spans(9.5), [
      { code: 'en', from: 0, to: 8 },
      { code: 'fr', from: 8, to: 9.5 },
    ])
    // ...and a change after the end of the audio is dropped.
    assert.deepEqual(t.spans(7), [{ code: 'en', from: 0, to: 7 }])
  })

  it('starts over after reset', () => {
    const t = new LanguageTimeline('en')
    t.resume(0)
    t.setLanguage('fr', 2000)
    t.reset('ur')
    t.resume(5000)
    t.pause(8000)
    assert.deepEqual(t.spans(3), [{ code: 'ur', from: 0, to: 3 }])
  })
})

describe('splitByLanguage', () => {
  const rate = 10
  const samples = Float32Array.from({ length: 100 }, (_, i) => i)

  it('cuts at the span boundaries', () => {
    const parts = splitByLanguage(samples, rate, [
      { code: 'en', from: 0, to: 4 },
      { code: 'fr', from: 4, to: 10 },
    ])
    assert.deepEqual(parts.map((p) => [p.code, p.audio.length, p.audio[0]]), [
      ['en', 40, 0],
      ['fr', 60, 40],
    ])
  })

  it('drops stretches too short to transcribe', () => {
    const parts = splitByLanguage(samples, rate, [
      { code: 'en', from: 0, to: 0.2 },
      { code: 'fr', from: 0.2, to: 10 },
    ])
    assert.deepEqual(parts.map((p) => p.code), ['fr'])
  })

  it('joins neighbouring parts in the same language', () => {
    const parts = splitByLanguage(samples, rate, [
      { code: 'en', from: 0, to: 2 },
      { code: 'en', from: 2, to: 5 },
    ])
    assert.equal(parts.length, 1)
    assert.equal(parts[0].audio.length, 50)
  })

  it('never reads past the end of the audio', () => {
    const parts = splitByLanguage(samples, rate, [{ code: 'en', from: 0, to: 50 }])
    assert.equal(parts[0].audio.length, 100)
  })
})

describe('createDownloadTracker', () => {
  it('reports nothing until a file size is known', () => {
    const update = createDownloadTracker()
    assert.equal(update({ status: 'initiate', file: 'a' }), null)
  })

  it('combines files by bytes', () => {
    const update = createDownloadTracker()
    update({ status: 'progress', file: 'big', loaded: 0, total: 900 })
    assert.equal(update({ status: 'progress', file: 'small', loaded: 50, total: 100 }), 0.05)
    assert.equal(update({ status: 'progress', file: 'big', loaded: 450, total: 900 }), 0.5)
    assert.equal(update({ status: 'done', file: 'big', total: 900 }), 950 / 1000)
    assert.equal(update({ status: 'done', file: 'small', total: 100 }), 1)
  })
})

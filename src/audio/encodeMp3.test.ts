import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { encodeSamplesToMp3, mixToMono, MP3_SAMPLE_RATE } from './encodeMp3.ts'

function sine(seconds: number, hz = 440) {
  const samples = new Float32Array(MP3_SAMPLE_RATE * seconds)
  for (let i = 0; i < samples.length; i++) samples[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / MP3_SAMPLE_RATE)
  return samples
}

describe('encodeSamplesToMp3', () => {
  it('produces a valid MP3 stream of the right size', async () => {
    const blob = await encodeSamplesToMp3(sine(10), MP3_SAMPLE_RATE)
    assert.equal(blob.type, 'audio/mpeg')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    assert.equal(bytes[0], 0xff, 'starts with an MPEG frame sync')
    assert.equal(bytes[1] & 0xe0, 0xe0)
    // 64 kbps for 10 s is 80,000 bytes.
    assert.ok(bytes.length > 70_000 && bytes.length < 90_000, `unexpected size ${bytes.length}`)
  })

  it('handles lengths that are not a multiple of the frame size and clipping input', async () => {
    const samples = sine(1).slice(0, 12_345)
    samples[0] = 5
    samples[1] = -5
    const blob = await encodeSamplesToMp3(samples, MP3_SAMPLE_RATE)
    assert.ok(blob.size > 0)
  })

  it('returns an empty file for no samples without throwing', async () => {
    const blob = await encodeSamplesToMp3(new Float32Array(0), MP3_SAMPLE_RATE)
    assert.equal(blob.type, 'audio/mpeg')
  })
})

describe('mixToMono', () => {
  it('returns a single channel untouched', () => {
    const left = Float32Array.of(1, 2)
    assert.equal(mixToMono([left]), left)
  })
  it('averages channels', () => {
    assert.deepEqual(Array.from(mixToMono([Float32Array.of(1, 0), Float32Array.of(0, 1)])), [0.5, 0.5])
  })
})

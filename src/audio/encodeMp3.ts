/**
 * Converts recorded audio to MP3.
 *
 * Browsers can only record WebM/Opus or MP4/AAC, so the finished recording is
 * decoded and re-encoded when the user downloads it. Speech is encoded as mono
 * at 16 kHz / 64 kbps, which keeps files small (about 0.5 MB a minute) and
 * clear.
 */

export const MP3_SAMPLE_RATE = 16000
const MP3_KBPS = 64
const FRAME = 1152 * 8

/** Encodes mono samples in the range -1..1 to MP3 bytes. */
export async function encodeSamplesToMp3(samples: Float32Array, sampleRate: number): Promise<Blob> {
  // Loaded on demand so the encoder is not part of the initial page load.
  const { Mp3Encoder } = await import('@breezystack/lamejs')
  const encoder = new Mp3Encoder(1, sampleRate, MP3_KBPS)
  const parts: Uint8Array[] = []

  for (let start = 0; start < samples.length; start += FRAME) {
    const end = Math.min(start + FRAME, samples.length)
    const pcm = new Int16Array(end - start)
    for (let i = start; i < end; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]))
      pcm[i - start] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff
    }
    const chunk = encoder.encodeBuffer(pcm)
    if (chunk.length > 0) parts.push(chunk)
  }
  const tail = encoder.flush()
  if (tail.length > 0) parts.push(tail)

  return new Blob(parts as BlobPart[], { type: 'audio/mpeg' })
}

/** Averages all channels of a decoded buffer into one. */
export function mixToMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0]
  const mono = new Float32Array(channels[0].length)
  for (const channel of channels) {
    for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / channels.length
  }
  return mono
}

import { decodeToMono } from './decodeAudio.ts'
import { encodeSamplesToMp3, MP3_SAMPLE_RATE } from './encodeMp3.ts'

/** Decodes a recording in the browser and re-encodes it as MP3. */
export async function convertToMp3(recording: Blob): Promise<Blob> {
  const { samples, sampleRate } = await decodeToMono(recording, MP3_SAMPLE_RATE)
  return encodeSamplesToMp3(samples, sampleRate)
}

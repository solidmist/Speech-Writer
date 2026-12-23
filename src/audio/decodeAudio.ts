import { mixToMono } from './encodeMp3.ts'

/** Decodes a recording (WebM/Opus, MP4/AAC, ...) to mono samples at the given rate. */
export async function decodeToMono(recording: Blob, sampleRate: number): Promise<{ samples: Float32Array; sampleRate: number }> {
  const data = await recording.arrayBuffer()
  // An offline context at the target rate makes the decoder resample for us.
  const context = new OfflineAudioContext(1, 1, sampleRate)
  const decoded = await context.decodeAudioData(data)
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i))
  return { samples: mixToMono(channels), sampleRate: decoded.sampleRate }
}

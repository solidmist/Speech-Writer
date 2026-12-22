import { encodeSamplesToMp3, mixToMono, MP3_SAMPLE_RATE } from './encodeMp3.ts'

/** Decodes a recording (WebM/Opus, MP4/AAC, ...) in the browser and re-encodes it as MP3. */
export async function convertToMp3(recording: Blob): Promise<Blob> {
  const data = await recording.arrayBuffer()
  // An offline context at the target rate makes the decoder resample for us.
  const context = new OfflineAudioContext(1, 1, MP3_SAMPLE_RATE)
  const decoded = await context.decodeAudioData(data)
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i))
  return encodeSamplesToMp3(mixToMono(channels), decoded.sampleRate)
}

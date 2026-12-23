/**
 * Runs Whisper off the main thread. The model (hundreds of MB) is downloaded
 * once and kept in the browser's cache by transformers.js.
 */
import { pipeline } from '@huggingface/transformers'
import { transcribeParts, type ModelChoice, type Transcriber } from './whisperCore.ts'
import type { WorkerRequest, WorkerResponse } from './TranscriptImprover.ts'

// The app compiles with the DOM lib, so describe the few worker globals used here.
const scope = self as unknown as {
  navigator: { gpu?: { requestAdapter(): Promise<unknown> } }
  postMessage(message: WorkerResponse): void
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
}

let loaded: { id: string; transcriber: Transcriber } | null = null

async function hasWebGpu(): Promise<boolean> {
  const gpu = scope.navigator.gpu
  if (!gpu) return false
  try {
    return (await gpu.requestAdapter()) !== null
  } catch {
    return false
  }
}

async function load(model: ModelChoice, onDownload: (event: never) => void): Promise<Transcriber> {
  if (loaded?.id === model.id) return loaded.transcriber
  const transcriber = (await pipeline('automatic-speech-recognition', model.id, {
    device: model.device,
    dtype: model.dtype as never,
    progress_callback: onDownload as never,
  })) as unknown as Transcriber
  loaded = { id: model.id, transcriber }
  return transcriber
}

function reply(message: WorkerResponse) {
  scope.postMessage(message)
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data
  if (request.type !== 'run') return
  try {
    const result = await transcribeParts(
      request.parts,
      await hasWebGpu(),
      load,
      (progress) => reply({ type: 'progress', id: request.id, ...progress }),
    )
    reply({ type: 'done', id: request.id, text: result.text, reduced: result.model.reduced })
  } catch (error) {
    reply({ type: 'error', id: request.id, message: error instanceof Error ? error.message : String(error) })
  }
}

/** The subset of transformers.js' progress events that carries byte counts. */
export interface ProgressEvent {
  status: string
  file?: string
  loaded?: number
  total?: number
}

/**
 * Combines the per-file download events into one 0..1 figure.
 * Returns null until at least one file size is known.
 */
export function createDownloadTracker() {
  const files = new Map<string, { loaded: number; total: number }>()
  return (event: ProgressEvent): number | null => {
    if (event.file && typeof event.total === 'number' && event.total > 0) {
      if (event.status === 'progress' || event.status === 'download' || event.status === 'initiate') {
        files.set(event.file, { loaded: event.loaded ?? 0, total: event.total })
      } else if (event.status === 'done') {
        files.set(event.file, { loaded: event.total, total: event.total })
      }
    }
    let loaded = 0
    let total = 0
    for (const file of files.values()) {
      loaded += file.loaded
      total += file.total
    }
    return total === 0 ? null : Math.min(1, loaded / total)
  }
}

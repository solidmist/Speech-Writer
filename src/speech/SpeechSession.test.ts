import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import {
  SpeechSession,
  type Recognition,
  type RecognitionConstructor,
  type RecognitionEvent,
  type SpeechErrorKind,
} from './SpeechSession.ts'

/**
 * A stand-in for the browser engine. Like Chrome's it throws if `start()` is
 * called on a running instance and only reports `end` when the test says so,
 * and the harness records any moment where two instances are running at once.
 */
interface EngineOptions {
  /** Answers for `available()`, by language code. Omit to model a browser without on-device support. */
  availability?: Record<string, string>
  /** Whether `install()` succeeds. */
  installs?: boolean
}

function createEngine(options: EngineOptions = {}) {
  const installed: string[][] = []
  const instances: FakeRecognition[] = []
  const overlaps: string[] = []

  class FakeRecognition implements Recognition {
    lang = ''
    continuous = false
    interimResults = false
    processLocally: boolean | undefined = undefined
    onresult: ((event: RecognitionEvent) => void) | null = null
    onerror: ((event: { error: string }) => void) | null = null
    onend: (() => void) | null = null
    running = false
    stopCalls = 0
    abortCalls = 0

    constructor() {
      instances.push(this)
    }

    start() {
      if (this.running) throw new Error('InvalidStateError')
      if (instances.some((other) => other !== this && other.running)) {
        overlaps.push(this.lang)
      }
      this.running = true
    }
    stop() {
      this.stopCalls += 1
    }
    abort() {
      this.abortCalls += 1
    }

    /** Test helpers. */
    say(transcript: string, isFinal = true) {
      this.onresult?.({
        resultIndex: 0,
        results: Object.assign([{ isFinal, 0: { transcript } }], {}),
      })
    }
    fail(error: string) {
      this.onerror?.({ error })
    }
    finish() {
      this.running = false
      this.onend?.()
    }
  }

  const Engine = FakeRecognition as unknown as RecognitionConstructor
  if (options.availability) {
    const availability = options.availability
    Engine.available = async ({ langs }) => (availability[langs[0]] ?? 'unavailable') as never
    Engine.install = async ({ langs }) => {
      installed.push(langs)
      if (options.installs === false) throw new Error('install failed')
      return true
    }
  }

  return { Engine, instances, overlaps, installed }
}

function setup(langs: readonly string[], engine?: RecognitionConstructor, engineOptions?: EngineOptions) {
  const fake = createEngine(engineOptions)
  const texts: string[] = []
  const fatals: SpeechErrorKind[] = []
  const session = new SpeechSession(
    langs,
    { onText: (text) => texts.push(text), onFatal: (kind) => fatals.push(kind) },
    engine ?? fake.Engine,
  )
  return {
    session,
    texts,
    fatals,
    instances: fake.instances,
    overlaps: fake.overlaps,
    installed: fake.installed,
    get text() {
      return texts.at(-1) ?? ''
    },
  }
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'Date'] }))
afterEach(() => mock.timers.reset())

describe('listening', () => {
  it('starts a continuous, interim-capable session in the selected language', () => {
    const t = setup(['en-US'])
    assert.equal(t.session.start(), true)
    assert.equal(t.instances.length, 1)
    assert.equal(t.instances[0].lang, 'en-US')
    assert.equal(t.instances[0].continuous, true)
    assert.equal(t.instances[0].interimResults, true)
  })

  it('shows in-progress words, then replaces them with the confirmed ones', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.instances[0].say('hello wor', false)
    assert.equal(t.text, 'hello wor')
    t.instances[0].say('hello world', true)
    assert.equal(t.text, 'hello world')
    t.instances[0].say('and more', true)
    assert.equal(t.text, 'hello world and more')
  })

  it('restarts after the engine ends on its own (silence timeout) in the same language', () => {
    const t = setup(['fr-FR'])
    t.session.start()
    t.instances[0].say('bonjour')
    mock.timers.tick(8000)
    t.instances[0].finish()
    mock.timers.tick(100)
    assert.equal(t.instances.length, 2)
    assert.equal(t.instances[1].lang, 'fr-FR')
    assert.deepEqual(t.fatals, [])
  })

  it('treats "no-speech" as routine and keeps going', () => {
    const t = setup(['en-US'])
    t.session.start()
    mock.timers.tick(6000)
    t.instances[0].fail('no-speech')
    t.instances[0].finish()
    mock.timers.tick(100)
    assert.equal(t.instances.length, 2)
    assert.deepEqual(t.fatals, [])
  })

  it('does not count long silent sessions as failures', () => {
    const t = setup(['en-US'])
    t.session.start()
    for (let i = 0; i < 6; i++) {
      mock.timers.tick(6000)
      t.instances.at(-1)!.finish()
      mock.timers.tick(100)
    }
    assert.equal(t.instances.length, 7)
    assert.deepEqual(t.fatals, [])
  })
})

describe('pause and resume', () => {
  it('keeps the transcript, accepts the trailing result, and appends after resuming', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.instances[0].say('one')
    t.session.stop()
    assert.equal(t.instances[0].stopCalls, 1)
    t.instances[0].say('two') // delivered while the engine winds down
    t.instances[0].finish()
    assert.equal(t.text, 'one two')

    t.session.start()
    assert.equal(t.instances.length, 2)
    t.instances[1].say('three')
    assert.equal(t.text, 'one two three')
  })

  it('waits for the old instance to end when resumed straight after pausing', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.session.stop()
    assert.equal(t.session.start(), true)
    assert.equal(t.instances.length, 1, 'must not start a second instance yet')
    t.instances[0].finish()
    assert.equal(t.instances.length, 2)
    assert.deepEqual(t.overlaps, [])
  })

  it('does not restart after stop()', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.session.stop()
    t.instances[0].finish()
    mock.timers.tick(5000)
    assert.equal(t.instances.length, 1)
  })
})

describe('switching language', () => {
  it('restarts in the new language mid-session and keeps what was said', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.instances[0].say('hello')

    t.session.setLangs(['fr-FR'])
    assert.equal(t.instances[0].stopCalls, 1, 'the old instance is asked to stop')
    assert.equal(t.instances.length, 1, 'the new one waits for the old one to end')

    t.instances[0].say('there') // trailing result in the old language
    t.instances[0].finish()
    assert.equal(t.instances.length, 2)
    assert.equal(t.instances[1].lang, 'fr-FR')
    assert.equal(t.text, 'hello there')

    t.instances[1].say('bonjour')
    assert.equal(t.text, 'hello there bonjour')

    mock.timers.tick(5000)
    assert.equal(t.instances.length, 2, 'the old instance ending must not trigger another restart')
    assert.deepEqual(t.overlaps, [])
    assert.deepEqual(t.fatals, [])
  })

  it('can cycle through all three languages in one recording', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.instances[0].say('hello')

    t.session.setLangs(['fr-FR'])
    t.instances[0].finish()
    t.instances[1].say('bonjour')

    t.session.setLangs(['ur-PK', 'ur-IN'])
    t.instances[1].finish()
    assert.equal(t.instances[2].lang, 'ur-PK')
    t.instances[2].say('سلام')

    assert.equal(t.text, 'hello bonjour سلام')
    assert.deepEqual(
      t.instances.map((instance) => instance.lang),
      ['en-US', 'fr-FR', 'ur-PK'],
    )
    assert.deepEqual(t.overlaps, [])
  })

  it('only starts one new instance when the language changes twice before the old one ends', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.session.setLangs(['fr-FR'])
    t.session.setLangs(['ur-PK', 'ur-IN'])
    t.instances[0].finish()
    assert.equal(t.instances.length, 2)
    assert.equal(t.instances[1].lang, 'ur-PK')
  })

  it('aborts and carries on if the old instance never reports "end"', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.session.setLangs(['fr-FR'])
    assert.equal(t.instances.length, 1)
    mock.timers.tick(1500)
    assert.equal(t.instances[0].abortCalls, 1)
    assert.equal(t.instances.length, 2)
    assert.equal(t.instances[1].lang, 'fr-FR')
    // A late "end" from the abandoned instance must be ignored.
    t.instances[0].finish()
    mock.timers.tick(5000)
    assert.equal(t.instances.length, 2)
  })

  it('does not start listening when the language changes while paused or idle', () => {
    const t = setup(['en-US'])
    t.session.setLangs(['fr-FR'])
    assert.equal(t.instances.length, 0)
    t.session.start()
    assert.equal(t.instances[0].lang, 'fr-FR')

    t.session.stop()
    t.instances[0].finish()
    t.session.setLangs(['ur-PK'])
    assert.equal(t.instances.length, 1)
    t.session.start()
    assert.equal(t.instances[1].lang, 'ur-PK')
  })

  it('ignores a "change" to the same language list', () => {
    const langs = ['en-US'] as const
    const t = setup(langs)
    t.session.start()
    t.session.setLangs(langs)
    assert.equal(t.instances[0].stopCalls, 0)
  })
})

describe('failures', () => {
  it('falls back to the next language code when one is not supported', () => {
    const t = setup(['ur-PK', 'ur-IN'])
    t.session.start()
    t.instances[0].fail('language-not-supported')
    t.instances[0].finish()
    mock.timers.tick(100)
    assert.equal(t.instances.length, 2)
    assert.equal(t.instances[1].lang, 'ur-IN')
    assert.deepEqual(t.fatals, [])
  })

  it('reports "language" once every code has been rejected, and stops', () => {
    const t = setup(['ur-PK', 'ur-IN'])
    t.session.start()
    t.instances[0].fail('language-not-supported')
    t.instances[0].finish()
    mock.timers.tick(100)
    t.instances[1].fail('language-not-supported')
    assert.deepEqual(t.fatals, ['language'])
    t.instances[1].finish()
    mock.timers.tick(5000)
    assert.equal(t.instances.length, 2, 'must not retry forever')
  })

  it('tries the first code again after switching away and back', () => {
    const t = setup(['ur-PK', 'ur-IN'])
    t.session.start()
    t.instances[0].fail('language-not-supported')
    t.instances[0].finish()
    mock.timers.tick(100)
    assert.equal(t.instances[1].lang, 'ur-IN')

    t.session.setLangs(['en-US'])
    t.instances[1].finish()
    t.session.setLangs(['ur-PK', 'ur-IN'])
    t.instances[2].finish()
    assert.equal(t.instances[3].lang, 'ur-PK')
  })

  const fatalCases: [string, SpeechErrorKind][] = [
    ['not-allowed', 'blocked'],
    ['service-not-allowed', 'blocked'],
    ['audio-capture', 'no-microphone'],
    ['network', 'network'],
  ]
  for (const [code, kind] of fatalCases) {
    it(`reports "${kind}" for "${code}" and does not restart`, () => {
      const t = setup(['en-US'])
      t.session.start()
      t.instances[0].fail(code)
      assert.deepEqual(t.fatals, [kind])
      assert.equal(t.instances[0].abortCalls, 1)
      t.instances[0].finish()
      mock.timers.tick(5000)
      assert.equal(t.instances.length, 1)
    })
  }

  it('gives up if the engine keeps ending immediately', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.instances[0].finish()
    mock.timers.tick(100)
    t.instances[1].finish()
    mock.timers.tick(100)
    t.instances[2].finish()
    assert.deepEqual(t.fatals, ['stopped'])
    mock.timers.tick(5000)
    assert.equal(t.instances.length, 3)
  })

  it('can listen again after a fatal error', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.instances[0].fail('not-allowed')
    t.instances[0].finish()
    assert.equal(t.session.start(), true)
    assert.equal(t.instances.length, 2)
  })

  it('reports "unsupported" and refuses to start without a speech engine', () => {
    const texts: string[] = []
    const fatals: SpeechErrorKind[] = []
    const session = new SpeechSession(['en-US'], {
      onText: (text) => texts.push(text),
      onFatal: (kind) => fatals.push(kind),
    })
    assert.equal(session.isSupported, false)
    assert.equal(session.start(), false)
    assert.deepEqual(fatals, ['unsupported'])
  })

  it('reports "stopped" if the engine refuses to start', () => {
    class Refuses implements Recognition {
      lang = ''
      continuous = false
      interimResults = false
      onresult = null
      onerror = null
      onend = null
      start() {
        throw new Error('InvalidStateError')
      }
      stop() {}
      abort() {}
    }
    const t = setup(['en-US'], Refuses)
    assert.equal(t.session.start(), false)
    assert.deepEqual(t.fatals, ['stopped'])
  })
})

describe('reset', () => {
  it('clears the transcript and ignores anything the old instance says afterwards', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.instances[0].say('hello')
    t.session.reset()
    assert.equal(t.text, '')
    t.instances[0].say('late words')
    t.instances[0].finish()
    mock.timers.tick(5000)
    assert.equal(t.text, '')
    assert.equal(t.instances[0].abortCalls, 1)
    assert.equal(t.instances.length, 1)
  })

  it('starts a fresh transcript afterwards', () => {
    const t = setup(['en-US'])
    t.session.start()
    t.instances[0].say('hello')
    t.session.reset()
    t.session.start()
    t.instances.at(-1)!.say('again')
    assert.equal(t.text, 'again')
  })
})

/** Lets pending promise callbacks (the engine's `available` and `install`) run. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve))

describe('on-device recognition', () => {
  it('uses it when the language pack is installed', async () => {
    const t = setup(['en-US'], undefined, { availability: { 'en-US': 'available' } })
    await settle()
    t.session.start()
    assert.equal(t.instances[0].processLocally, true)
  })

  it('uses the cloud engine when the browser has no on-device support', () => {
    const t = setup(['en-US'])
    t.session.start()
    assert.equal(t.instances[0].processLocally, undefined)
  })

  it('uses the cloud engine when the language is not available on-device', async () => {
    const t = setup(['ur-PK', 'ur-IN', 'ur'], undefined, { availability: { 'en-US': 'available' } })
    await settle()
    t.session.start()
    assert.equal(t.instances[0].processLocally, undefined)
    assert.deepEqual(t.installed, [])
  })

  it('starts on the cloud while a pack downloads, then goes on-device at the next restart', async () => {
    const t = setup(['en-US'], undefined, { availability: { 'en-US': 'downloadable' } })
    await settle()
    t.session.start()
    assert.deepEqual(t.installed, [['en-US']])
    assert.equal(t.instances[0].processLocally, undefined, 'does not wait for the download')
    await settle()
    // The engine ends after a stretch of silence; the restart picks up the pack.
    t.instances[0].say('hello')
    t.instances[0].finish()
    mock.timers.tick(100)
    assert.equal(t.instances[1].processLocally, true)
    assert.equal(t.text, 'hello')
  })

  it('stays on the cloud if the download fails, without reporting an error', async () => {
    const t = setup(['en-US'], undefined, { availability: { 'en-US': 'downloadable' }, installs: false })
    await settle()
    t.session.start()
    await settle()
    t.instances[0].say('hello')
    t.instances[0].finish()
    mock.timers.tick(100)
    assert.equal(t.instances[1].processLocally, undefined)
    assert.deepEqual(t.fatals, [])
  })

  it('does not download the same pack twice', async () => {
    const t = setup(['en-US'], undefined, { availability: { 'en-US': 'downloadable' } })
    await settle()
    t.session.start()
    t.session.stop()
    t.session.start()
    assert.equal(t.installed.length, 1)
  })

  it('falls back to the cloud for the same code if the on-device engine rejects the language', async () => {
    const t = setup(['ur-PK', 'ur-IN'], undefined, { availability: { 'ur-PK': 'available' } })
    await settle()
    t.session.start()
    assert.equal(t.instances[0].processLocally, true)
    t.instances[0].fail('language-not-supported')
    t.instances[0].finish()
    mock.timers.tick(100)
    assert.equal(t.instances[1].lang, 'ur-PK', 'the code is not skipped')
    assert.equal(t.instances[1].processLocally, undefined)
    assert.deepEqual(t.fatals, [])
  })

  it('checks the new language when switching mid-recording', async () => {
    const t = setup(['en-US'], undefined, { availability: { 'en-US': 'available', 'fr-FR': 'available' } })
    await settle()
    t.session.start()
    const french = ['fr-FR'] as const
    t.session.setLangs(french)
    await settle()
    t.instances[0].finish()
    // The first French instance may start before the check finishes; the next one is on-device.
    t.instances.at(-1)!.finish()
    mock.timers.tick(200)
    assert.equal(t.instances.at(-1)!.lang, 'fr-FR')
    assert.equal(t.instances.at(-1)!.processLocally, true)
    assert.equal(t.overlaps.length, 0)
  })

  it('stays on the cloud if the availability check itself fails', async () => {
    const fake = createEngine({ availability: {} })
    fake.Engine.available = () => Promise.reject(new Error('boom'))
    const t = setup(['en-US'], fake.Engine)
    await settle()
    t.session.start()
    assert.equal(fake.instances[0].processLocally, undefined)
    assert.deepEqual(t.fatals, [])
  })
})

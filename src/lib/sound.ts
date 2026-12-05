// WebAudio: музична скринька «Щедрик» (М. Леонтович, 1916, суспільне надбання) і паперові ефекти.
// AudioContext створюється/відновлюється лише після жесту користувача (iOS).
import { content } from '../content'

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext }

let ctx: AudioContext | null = null
let out: GainNode | null = null // загальний вимикач
let musicBus: GainNode | null = null // скринька + «кімната»
let fxBus: GainNode | null = null
let noise: AudioBuffer | null = null
let musicEl: HTMLAudioElement | null = null

let enabled = true
let unlocked = false
let musicRunning = false
let schedTimer = 0
let lastSnip = 0

// ── ноти ─────────────────────────────────────────────
const F = {
  G3: 196.0,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
  G5: 783.99,
  Bb5: 932.33,
  D6: 1174.66,
} as const

const BEAT = 60 / 132 // ♩ ≈ 132, розмір 3/4
const BAR_BEATS = 3
const LOOP_BARS = 18

interface Ev {
  beat: number
  f: number
  vel: number
}

/** Петля на 18 тактів: 1–4 мотив; 5–8 + верхній голос і бас; 9–16 те саме з варіацією гучності; 17–18 пауза. */
const EVENTS: Ev[] = (() => {
  const motif: Array<[number, number]> = [
    [0, F.Bb4],
    [1, F.A4],
    [1.5, F.Bb4],
    [2, F.G4],
  ]
  const upper: Array<[number, number]> = [
    [0, F.D5],
    [1, F.C5],
    [1.5, F.D5],
    [2, F.Bb4],
  ]
  const ev: Ev[] = []
  for (let bar = 0; bar < 16; bar++) {
    const b0 = bar * BAR_BEATS
    const vary = bar >= 8 ? 0.82 + 0.18 * Math.abs(Math.sin(bar * 1.7)) : 1
    for (const [o, f] of motif) ev.push({ beat: b0 + o, f, vel: 0.9 * vary })
    if (bar >= 4) {
      for (const [o, f] of upper) ev.push({ beat: b0 + o, f, vel: 0.5 * vary })
      ev.push({ beat: b0, f: F.G3, vel: 0.6 * vary })
    }
  }
  return ev.sort((a, b) => a.beat - b.beat)
})()

// ── граф ─────────────────────────────────────────────
function ensure(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as WebkitWindow).webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    out = ctx.createGain()
    out.gain.value = enabled ? 1 : 0
    out.connect(ctx.destination)

    musicBus = ctx.createGain()
    musicBus.gain.value = 0.16
    musicBus.connect(out)
    // «кімната»: delay 0.23 с, feedback .25, lowpass 2.4 кГц
    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.23
    const fb = ctx.createGain()
    fb.gain.value = 0.25
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 2400
    musicBus.connect(delay)
    delay.connect(lp)
    lp.connect(fb)
    fb.connect(delay)
    lp.connect(out)

    fxBus = ctx.createGain()
    fxBus.gain.value = 0.55
    fxBus.connect(out)

    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

/** Нота скриньки: sine f + 3f (.12) + 4.2f (.05), атака 5 мс, згасання ≈1.1 с. */
function boxNote(t: number, f: number, vel: number, dest: AudioNode): void {
  if (!ctx) return
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vel), t + 0.005)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1)
  g.connect(dest)
  for (const [mul, amp] of [
    [1, 1],
    [3, 0.12],
    [4.2, 0.05],
  ] as const) {
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.value = f * mul
    const og = ctx.createGain()
    og.gain.value = amp
    o.connect(og)
    og.connect(g)
    o.start(t)
    o.stop(t + 1.2)
  }
}

// ── планувальник (lookahead 100 мс, тік 25 мс) ───────
let loopStart = 0
let evIndex = 0
const LOOP_SEC = LOOP_BARS * BAR_BEATS * BEAT

function schedule(): void {
  if (!ctx || !musicBus) return
  const horizon = ctx.currentTime + 0.1
  for (;;) {
    const ev = EVENTS[evIndex]
    if (!ev) {
      loopStart += LOOP_SEC
      evIndex = 0
      continue
    }
    const t = loopStart + ev.beat * BEAT
    if (t >= horizon) break
    if (t >= ctx.currentTime - 0.02) boxNote(t, ev.f, ev.vel, musicBus)
    evIndex++
  }
}

function startMusic(): void {
  if (musicRunning || !enabled || !unlocked) return
  musicRunning = true
  if (content.music.src) {
    musicEl ??= Object.assign(new Audio(content.music.src), { loop: true, volume: 0.5 })
    void musicEl.play().catch(() => (musicRunning = false))
    return
  }
  const c = ensure()
  if (!c) return
  loopStart = c.currentTime + 0.15
  evIndex = 0
  schedTimer = window.setInterval(schedule, 25)
  schedule()
}

function stopMusic(): void {
  musicRunning = false
  window.clearInterval(schedTimer)
  musicEl?.pause()
}

// ── ефекти ───────────────────────────────────────────
function noiseBurst(dur: number, filter: BiquadFilterNode, peak: number, attack = 0.002): void {
  if (!ctx || !noise || !fxBus) return
  const t = ctx.currentTime
  const src = ctx.createBufferSource()
  src.buffer = noise
  src.playbackRate.value = 0.9 + Math.random() * 0.2
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(filter)
  filter.connect(g)
  g.connect(fxBus)
  src.start(t, Math.random() * 0.5)
  src.stop(t + dur + 0.02)
}

const ready = (): boolean => enabled && unlocked && !!ensure()

// iOS: WebAudio за замовчуванням «дзвінковий» і мовчить, коли на телефоні беззвучний режим.
// Safari 16.4+: audioSession 'playback' — грає як музика. Старіші: тихий <audio> у циклі тримає сесію «медіа».
type SessionNavigator = Navigator & { audioSession?: { type: string } }
let silentEl: HTMLAudioElement | null = null
function silentWav(): string {
  const n = 800 // 0.1 с тиші, 8 кГц, 8 біт
  const b = new DataView(new ArrayBuffer(44 + n))
  const str = (o: number, t: string): void => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF')
  b.setUint32(4, 36 + n, true)
  str(8, 'WAVEfmt ')
  b.setUint32(16, 16, true)
  b.setUint16(20, 1, true)
  b.setUint16(22, 1, true)
  b.setUint32(24, 8000, true)
  b.setUint32(28, 8000, true)
  b.setUint16(32, 1, true)
  b.setUint16(34, 8, true)
  str(36, 'data')
  b.setUint32(40, n, true)
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128)
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }))
}
function mediaSession(): void {
  const nav = navigator as SessionNavigator
  if (nav.audioSession) {
    try {
      nav.audioSession.type = 'playback'
    } catch {
      /* не підтримується — ок */
    }
    return
  }
  if (!/iP(hone|ad|od)|Macintosh.*Mobile/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent))) return
  silentEl ??= Object.assign(new Audio(silentWav()), { loop: true })
  silentEl.setAttribute('playsinline', '')
  void silentEl.play().catch(() => undefined)
}

export const sound = {
  /** Викликати в обробнику жесту (click/pointerup/keydown). */
  unlock(): void {
    unlocked = true
    if (enabled) {
      mediaSession()
      ensure()
      startMusic()
    }
  },
  /** Чи справді вже грає (iOS може не відновити контекст із першого жесту). */
  running(): boolean {
    return !enabled || (content.music.src ? !!musicEl && !musicEl.paused : ctx?.state === 'running')
  },
  setEnabled(on: boolean): void {
    enabled = on
    if (ctx && out) out.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05)
    if (on) startMusic()
    else stopMusic()
  },
  /** Вкладка схована → пауза; повернулась → продовжуємо. */
  setHidden(hidden: boolean): void {
    if (hidden) {
      void ctx?.suspend()
      silentEl?.pause()
      musicEl?.pause()
    } else if (enabled && unlocked) {
      void ctx?.resume()
      void silentEl?.play().catch(() => undefined)
      if (musicEl && musicRunning) void musicEl.play().catch(() => undefined)
    }
  },
  /** Клацання ножиць: шум 60 мс → bandpass 3.5–5 кГц, Q 1.2; не частіше ніж раз на 70 мс. */
  snip(): void {
    if (!ready() || !ctx) return
    const now = performance.now()
    if (now - lastSnip < 70) return
    lastSnip = now
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 3500 + Math.random() * 1500
    bp.Q.value = 1.2
    noiseBurst(0.06, bp, 0.9)
  },
  /** «Поп» шматка: sine 600→300 Гц, 120 мс. */
  pop(): void {
    if (!ready() || !ctx || !fxBus) return
    const t = ctx.currentTime
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(600, t)
    o.frequency.exponentialRampToValueAtTime(300, t + 0.12)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
    o.connect(g)
    g.connect(fxBus)
    o.start(t)
    o.stop(t + 0.14)
  },
  /** Шелест паперу: шум через lowpass, 250 мс. */
  rustle(): void {
    if (!ready() || !ctx) return
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1400
    noiseBurst(0.25, lp, 0.35, 0.06)
  },
  /** Дзвіночок у фіналі: G5 B♭5 D6 звуком скриньки. */
  chime(): void {
    if (!ready() || !ctx || !fxBus) return
    const t = ctx.currentTime + 0.02
    ;[F.G5, F.Bb5, F.D6].forEach((f, i) => boxNote(t + i * 0.16, f, 0.35, fxBus!))
  },
}

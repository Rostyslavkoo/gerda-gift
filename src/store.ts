import { reactive } from 'vue'
import { content } from './content'
import { gateOpen } from './lib/gate'

export const SCENES = ['gate', 'teaser', 'night', 'letter', 'cut', 'garland', 'coupon', 'finale'] as const
export type SceneId = (typeof SCENES)[number]

const isScene = (v: string | null): v is SceneId => v !== null && (SCENES as readonly string[]).includes(v)

const params = new URLSearchParams(window.location.search)
const SOUND_KEY = 'gerda.sound'

function readSound(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true
  }
}

function isLocked(): boolean {
  if (!content.unlockAt || params.has('force')) return false
  const at = new Date(content.unlockAt).getTime()
  return Number.isFinite(at) && Date.now() < at
}

function initialScene(): SceneId {
  const q = params.get('scene')
  if (isScene(q)) return q
  if (content.gate.hash && !gateOpen(content.gate.hash)) return 'gate'
  return afterGate()
}

/** куди йти після замка: тизер, якщо ще рано, інакше «Ніч» */
export function afterGate(): SceneId {
  return isLocked() ? 'teaser' : 'night'
}

function initialMemory(): number {
  const m = Number.parseInt(params.get('m') ?? '', 10)
  if (!Number.isFinite(m)) return 0
  return Math.min(Math.max(m, 0), content.memories.length - 1)
}

export const debug = params.get('debug') === '1'

export const store = reactive({
  scene: initialScene() as SceneId,
  memoryIndex: initialMemory(),
  soundOn: readSound(),
  pillowLifted: false,
  /** індекс спогаду, відкритого в лайтбоксі */
  lightbox: null as number | null,
  /** лічильник перезапусків: ключ для повного перемонтування сцен */
  run: 0,
})

export function go(scene: SceneId): void {
  store.scene = scene
}

export function nextMemory(): void {
  if (store.memoryIndex < content.memories.length - 1) store.memoryIndex++
  else go('garland')
}

export function setSound(on: boolean): void {
  store.soundOn = on
  try {
    window.localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch {
    /* приватний режим — не страшно */
  }
}

export function restart(): void {
  store.memoryIndex = 0
  store.pillowLifted = false
  store.lightbox = null
  store.run++
  store.scene = 'night'
}

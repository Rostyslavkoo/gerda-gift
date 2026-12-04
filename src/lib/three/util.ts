// Спільне для 3D-сцен. Модуль вантажиться лише динамічно (окремий чанк із three).
import * as THREE from 'three'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import { getGrainUrl } from '../paper'

export { THREE }

export interface RendererOptions {
  alpha?: boolean
  maxDpr?: number
  shadows?: boolean
  stencil?: boolean
}

/** телефон/планшет: менша щільність пікселів і рідші кадри для фонової анімації */
export const PHONE = window.matchMedia('(pointer: coarse)').matches

/**
 * Обмежувач кадрів для фонових циклів: true — малювати цей кадр.
 * На телефоні 30 fps (сніг, вікно), на десктопі без обмежень.
 */
export function frameGate(fps = PHONE ? 30 : 0): (t: number) => boolean {
  if (!fps) return () => true
  const step = 1000 / fps - 2
  let next = 0
  return (t) => {
    if (t < next) return false
    next = t + step
    return true
  }
}

export function createRenderer(canvas: HTMLCanvasElement, o: RendererOptions = {}): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({
    canvas,
    alpha: o.alpha ?? true,
    // згладжування на екрані з високою щільністю пікселів майже не видно, а коштує дорого
    antialias: !PHONE,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
    stencil: o.stencil ?? false,
  })
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.maxDpr ?? 2))
  r.setClearColor(0x000000, 0)
  r.outputColorSpace = THREE.SRGBColorSpace
  if (o.shadows) {
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFSoftShadowMap
  }
  return r
}

/**
 * Перспективна камера, у якій площина z=0 має розмір w×h одиниць
 * (одиниця = піксель або одиниця viewBox). Центр — (cx, cy).
 */
export function fitCamera(cam: THREE.PerspectiveCamera, w: number, h: number, cx = 0, cy = 0): number {
  cam.aspect = w / h
  const dist = h / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
  cam.position.set(cx, cy, dist)
  cam.lookAt(cx, cy, 0)
  cam.near = Math.max(1, dist / 20)
  cam.far = dist * 4
  cam.updateProjectionMatrix()
  return dist
}

/** Масштаб, з яким шар на глибині z (<0) виглядає так само, як на z=0. */
export const depthScale = (dist: number, z: number): number => (dist - z) / dist

const svgLoader = new SVGLoader()

/** Фігури THREE.Shape з SVG-розмітки (paths, circle, ellipse, transform). Координати SVG як є. */
export function shapesFromSvg(markup: string): THREE.Shape[] {
  const data = svgLoader.parse(`<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`)
  const out: THREE.Shape[] = []
  for (const p of data.paths) out.push(...p.toShapes())
  return out
}
export const shapesFromPath = (d: string): THREE.Shape[] => shapesFromSvg(`<path d="${d}"/>`)

let grainTex: Promise<THREE.Texture> | null = null
/** Зерно паперу як повторювана текстура (множиться на колір матеріалу). */
export function grainTexture(): Promise<THREE.Texture> {
  grainTex ??= getGrainUrl().then(
    (url) =>
      new Promise<THREE.Texture>((resolve) => {
        new THREE.TextureLoader().load(url, (t) => {
          t.wrapS = t.wrapT = THREE.RepeatWrapping
          t.colorSpace = THREE.SRGBColorSpace
          resolve(t)
        })
      }),
  )
  return grainTex
}

export function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

/** Звільнити геометрії, матеріали й текстури всього дерева. */
export function disposeTree(root: THREE.Object3D): void {
  const seen = new Set<unknown>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.geometry && !seen.has(mesh.geometry)) {
      seen.add(mesh.geometry)
      mesh.geometry.dispose()
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []
    for (const m of mats) {
      if (seen.has(m)) continue
      seen.add(m)
      for (const v of Object.values(m)) if (v instanceof THREE.Texture && !seen.has(v)) {
        seen.add(v)
        v.dispose()
      }
      m.dispose()
    }
  })
}

export function destroyRenderer(r: THREE.WebGLRenderer): void {
  // Малювання зупиняємо одразу, а контекст звільняємо після переходу між сценами (700 ms):
  // втрачений контекст браузер малює білим, і канвас, що ще згасає, блимав би білим блоком.
  r.setAnimationLoop(null)
  window.setTimeout(() => {
    r.dispose()
    r.forceContextLoss()
  }, 1000)
}

/** Колір із CSS-змінної (для узгодження з палітрою). */
export function cssColor(name: string, fallback: string): THREE.Color {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return new THREE.Color(v || fallback)
}

// Вікно-діорама: шари паперу з живого SVG розставлені в глибину, камера йде за пальцем/нахилом.
import { THREE, frameGate, createRenderer, fitCamera, depthScale, destroyRenderer, disposeTree, canvasTexture, shapesFromPath } from './util'
import { rasterize, type RasterBox } from '../svgRaster'
import { subscribeParallax } from '../parallax'

export interface Window3DOptions {
  canvas: HTMLCanvasElement
  svg: SVGSVGElement
  arch: string
  /** рукописний рядок у небі: малюємо шрифтом сторінки (у SVG-зображенні його нема) */
  line?: { text: string; x: number; y: number; rotate: number; size: number; color: string; opacity: number; font: string }
  onContextLost?: () => void
}
export interface Window3D {
  destroy(): void
}

// канвас = viewBox із запасом під тінь рами й зсув шарів
export const WIN_BOX: RasterBox = { x: -12, y: -12, w: 324, h: 386 }
const CX = WIN_BOX.x + WIN_BOX.w / 2
const CY = WIN_BOX.y + WIN_BOX.h / 2
const wx = (x: number): number => x - CX
const wy = (y: number): number => CY - y

// глибина шарів (одиниці viewBox); рама в площині z=0
const DEPTH = { sky: -210, stars: -200, far: -140, mid: -90, santa: -62, near: -50, frame: 0 } as const
type LayerName = keyof typeof DEPTH

const STAR_PATH = (() => {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 1 : 0.45
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${Math.cos(a) * r} ${Math.sin(a) * r}`)
  }
  return `M${pts.join(' L')} Z`
})()

export async function mountWindow3D(o: Window3DOptions): Promise<Window3D> {
  const { canvas, svg } = o
  const defs = svg.querySelector('defs')
  const layer = (n: LayerName): Element | null => svg.querySelector(`[data-layer="${n}"]`)

  const cssW = canvas.clientWidth || 300
  const scale = Math.min(3, Math.max(1.5, ((cssW * Math.min(window.devicePixelRatio || 1, 2)) / WIN_BOX.w) * 1.1))

  // ── растри шарів ───────────────────────────────────
  const names: LayerName[] = ['sky', 'far', 'mid', 'near', 'frame']
  const rasters = await Promise.all(
    names.map((n) => {
      const el = layer(n)
      return el ? rasterize([el], defs, WIN_BOX, scale) : Promise.resolve(null)
    }),
  )
  // рукописний рядок — на небо
  const skyCanvas = rasters[0]
  if (skyCanvas && o.line?.text) {
    await document.fonts.load(`${o.line.size}px ${o.line.font}`).catch(() => [])
    const c = skyCanvas.getContext('2d')
    if (c) {
      c.save()
      c.scale(scale, scale)
      c.translate(-WIN_BOX.x, -WIN_BOX.y)
      c.translate(o.line.x, o.line.y)
      c.rotate((o.line.rotate * Math.PI) / 180)
      c.globalAlpha = o.line.opacity
      c.fillStyle = o.line.color
      c.font = `${o.line.size}px ${o.line.font}`
      c.fillText(o.line.text, 0, 0)
      c.restore()
    }
  }
  // Миколай: лише фігурка (без анімаційної обгортки), локальні координати −16…16 × −40…4
  const santaEl = layer('santa')?.querySelector('.mykolai-bob') ?? null
  const SANTA_BOX: RasterBox = { x: -16, y: -40, w: 32, h: 44 }
  const santaFill = santaEl?.getAttribute('fill') ?? '#0d1230'
  const santaCanvasFilled = santaEl
    ? await rasterize(Array.from(santaEl.children), null, SANTA_BOX, scale * 2).then((c) => tint(c, santaFill))
    : null

  // зірки: позиції з живих елементів
  interface StarInfo { x: number; y: number; s: number; rot: number; dur: number; delay: number }
  const stars: StarInfo[] = Array.from(layer('stars')?.querySelectorAll('path') ?? []).map((el) => {
    const m = (el as SVGGraphicsElement).transform.baseVal.consolidate()?.matrix
    const st = (el as SVGElement).style
    return {
      x: m?.e ?? 0,
      y: m?.f ?? 0,
      s: m ? Math.hypot(m.a, m.b) : 3,
      rot: m ? Math.atan2(m.b, m.a) : 0,
      dur: parseFloat(st.animationDuration) || 3,
      delay: parseFloat(st.animationDelay) || 0,
    }
  })

  // ── three ──────────────────────────────────────────
  const renderer = createRenderer(canvas, { alpha: true, maxDpr: 2, stencil: true })
  // стенсил для «отвору» арки
  const gl = renderer.getContext()
  const hasStencil = !!gl.getContextAttributes()?.stencil
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, WIN_BOX.w / WIN_BOX.h, 1, 4000)
  let dist = fitCamera(camera, WIN_BOX.w, WIN_BOX.h)

  const inside = (m: THREE.Material): void => {
    if (!hasStencil) return
    m.stencilWrite = true
    m.stencilRef = 1
    m.stencilFunc = THREE.EqualStencilFunc
    m.stencilFail = THREE.KeepStencilOp
    m.stencilZFail = THREE.KeepStencilOp
    m.stencilZPass = THREE.KeepStencilOp
  }

  // маска арки в площині рами
  if (hasStencil) {
    const maskMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide })
    maskMat.stencilWrite = true
    maskMat.stencilRef = 1
    maskMat.stencilFunc = THREE.AlwaysStencilFunc
    maskMat.stencilZPass = THREE.ReplaceStencilOp
    const mask = new THREE.Mesh(new THREE.ShapeGeometry(shapesFromPath(o.arch)), maskMat)
    mask.scale.set(1, -1, 1)
    mask.position.set(-CX, CY, 0)
    mask.renderOrder = 0
    scene.add(mask)
  }

  const plane = new THREE.PlaneGeometry(WIN_BOX.w, WIN_BOX.h)
  const order: Record<LayerName, number> = { sky: 1, stars: 2, far: 3, mid: 4, santa: 5, near: 6, frame: 7 }
  const meshes: Partial<Record<LayerName, THREE.Mesh>> = {}
  names.forEach((n, i) => {
    const c = rasters[i]
    if (!c) return
    const mat = new THREE.MeshBasicMaterial({ map: canvasTexture(c), transparent: true, depthTest: false, depthWrite: false })
    if (n !== 'frame') inside(mat)
    const mesh = new THREE.Mesh(plane, mat)
    mesh.renderOrder = order[n]
    scene.add(mesh)
    meshes[n] = mesh
  })

  // зірки
  const starCanvas = document.createElement('canvas')
  starCanvas.width = starCanvas.height = 64
  const sc = starCanvas.getContext('2d')
  if (sc) {
    sc.translate(32, 32)
    sc.scale(30, 30)
    sc.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() || '#f8f1e4'
    sc.fill(new Path2D(STAR_PATH))
  }
  const starTex = canvasTexture(starCanvas)
  const starGeo = new THREE.PlaneGeometry(2, 2)
  const starGroup = new THREE.Group()
  starGroup.renderOrder = order.stars
  const starMeshes = stars.map((st) => {
    const mat = new THREE.MeshBasicMaterial({ map: starTex, transparent: true, depthTest: false, depthWrite: false })
    inside(mat)
    const m = new THREE.Mesh(starGeo, mat)
    m.renderOrder = order.stars
    m.position.set(wx(st.x), wy(st.y), 0)
    m.scale.setScalar(st.s)
    m.rotation.z = -st.rot
    starGroup.add(m)
    return { m, mat, st }
  })
  scene.add(starGroup)

  // Миколай: опорна точка — ноги
  const santaPivot = new THREE.Group()
  if (santaCanvasFilled) {
    const mat = new THREE.MeshBasicMaterial({ map: canvasTexture(santaCanvasFilled), transparent: true, depthTest: false, depthWrite: false })
    inside(mat)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(SANTA_BOX.w, SANTA_BOX.h), mat)
    m.renderOrder = order.santa
    m.position.set(0, SANTA_BOX.h / 2 - 4, 0) // низ коробки на y=4 → ноги на 0
    santaPivot.add(m)
  }
  const santaLayer = new THREE.Group()
  santaLayer.add(santaPivot)
  scene.add(santaLayer)

  // розставити по глибині з компенсацією масштабу (у спокої все збігається з SVG)
  const place = (): void => {
    for (const n of names) {
      const m = meshes[n]
      if (!m) continue
      const z = DEPTH[n]
      const k = depthScale(dist, z)
      m.position.set(0, 0, z)
      m.scale.set(k, k, 1)
    }
    const ks = depthScale(dist, DEPTH.stars)
    starGroup.position.set(0, 0, DEPTH.stars)
    starGroup.scale.set(ks, ks, 1)
    const kn = depthScale(dist, DEPTH.santa)
    santaLayer.position.set(0, 0, DEPTH.santa)
    santaLayer.scale.set(kn, kn, 1)
  }
  place()

  // ── розмір ─────────────────────────────────────────
  const resize = (): void => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    dist = fitCamera(camera, WIN_BOX.w, WIN_BOX.h)
    place()
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)

  // ── паралакс ───────────────────────────────────────
  let px = 0
  let py = 0
  const unsub = subscribeParallax((x, y) => {
    px = x
    py = y
  })

  const ease = (t: number): number => t * t * (3 - 2 * t)
  const gate = frameGate()
  renderer.setAnimationLoop((t: number) => {
    if (!gate(t)) return
    const s = t / 1000
    camera.position.set(px * 34, -py * 22, dist)
    camera.lookAt(0, 0, -40)

    for (const { mat, st } of starMeshes) {
      const k = (((s - st.delay) / st.dur) % 2 + 2) % 2
      mat.opacity = 0.4 + 0.6 * ease(k < 1 ? k : 2 - k)
    }
    // 90 с цикл, перші 45 с іде зліва направо (як у CSS-версії, затримка −2 с)
    const ct = (s + 2) % 90
    santaPivot.visible = ct < 45
    if (santaPivot.visible) {
      const b = (s / 0.7) % 2
      const bob = ease(b < 1 ? b : 2 - b)
      santaPivot.position.set(wx(-30 + (360 * ct) / 45), wy(318) + bob * 1.4, 0)
      santaPivot.rotation.z = -THREE.MathUtils.degToRad(-2.5 + 5 * bob)
    }
    renderer.render(scene, camera)
  })

  const onLost = (e: Event): void => {
    e.preventDefault()
    o.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  return {
    destroy() {
      unsub()
      ro.disconnect()
      canvas.removeEventListener('webglcontextlost', onLost)
      destroyRenderer(renderer)
      disposeTree(scene)
    },
  }
}

/** Пофарбувати непрозорі пікселі в колір (fill групи не переноситься на клони дітей). */
function tint(c: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const ctx = c.getContext('2d')
  if (!ctx) return c
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, c.width, c.height)
  return c
}

// Глобальний 3D-шар над сценами: паперові сніжинки й конфеті. Один WebGL-контекст на обидва.
import { THREE, frameGate, createRenderer, fitCamera, destroyRenderer, disposeTree, canvasTexture } from './util'
import { snowflakeVariants } from '../snowflake'
import { mulberry32, range } from '../rng'

export interface Overlay3D {
  setSnowDim(dim: boolean): void
  confetti(count?: number, spread?: number): void
  destroy(): void
}

interface Flake {
  mesh: THREE.Mesh
  speed: number // px/с
  x0: number
  swayAmp: number
  swayFreq: number
  phase: number
  spinX: number
  spinY: number
}
interface Piece {
  mesh: THREE.Mesh
  t0: number
  dur: number
  x0: number
  y0: number
  fall: number
  sway: number
  dir: number
  rx: number
  ry: number
  rz: number
}

const CONFETTI_PATHS = {
  heart: 'M12 21 C9 18.5 2 14 2 8.5 C2 5 4.5 3 7.2 3 C9.3 3 11 4.3 12 6.2 C13 4.3 14.7 3 16.8 3 C19.5 3 22 5 22 8.5 C22 14 15 18.5 12 21 Z',
  star: 'M12 1.6 L14.9 8.3 L22.1 8.9 L16.6 13.6 L18.3 20.7 L12 16.9 L5.7 20.7 L7.4 13.6 L1.9 8.9 L9.1 8.3 Z',
  circle: 'M12 3 A9 9 0 1 0 12.01 3 Z',
} as const

/** Біла форма на прозорому — колір дає матеріал. */
function shapeCanvas(d: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  ctx.scale(64 / 24, 64 / 24)
  ctx.fillStyle = '#fff'
  ctx.fill(new Path2D(d))
  return c
}

export function mountOverlay(canvas: HTMLCanvasElement): Overlay3D {
  const renderer = createRenderer(canvas, { alpha: true, maxDpr: 1.25 })
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(35, 1, 1, 5000)
  let W = window.innerWidth
  let H = window.innerHeight

  const resize = (): void => {
    W = window.innerWidth
    H = window.innerHeight
    renderer.setSize(W, H, false)
    fitCamera(camera, W, H)
  }
  resize()
  window.addEventListener('resize', resize)

  // світло: тепле розсіяне + «місячне» згори, щоб папір ловив відблиски на поворотах
  scene.add(new THREE.AmbientLight(0xfff3e0, 2.0))
  const key = new THREE.DirectionalLight(0xffffff, 1.4)
  key.position.set(-0.4, 1, 0.8)
  scene.add(key)

  // ── сніг ────────────────────────────────────────────
  const rng = mulberry32(606)
  const count = window.matchMedia('(min-width: 768px)').matches ? 22 : 10
  const urls = snowflakeVariants(true, 128)
  const loader = new THREE.TextureLoader()
  const snowMats = urls.map((u) => {
    const tex = loader.load(u)
    tex.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshLambertMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: 1,
    })
  })
  const plane = new THREE.PlaneGeometry(1, 1)
  const flakes: Flake[] = []
  const snow = new THREE.Group()
  scene.add(snow)
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(plane, snowMats[i % snowMats.length])
    const size = range(rng, 18, 48)
    mesh.scale.set(size, size, 1)
    mesh.position.set(range(rng, -W / 2, W / 2), range(rng, -H / 2 - 60, H / 2 + 60), range(rng, -80, 80))
    const f: Flake = {
      mesh,
      speed: (H + 120) / range(rng, 14, 26),
      x0: mesh.position.x,
      swayAmp: 14,
      swayFreq: (Math.PI * 2) / range(rng, 6, 12),
      phase: range(rng, 0, Math.PI * 2),
      spinX: range(rng, 0.4, 1.1),
      spinY: range(rng, 0.3, 0.9) * (rng() < 0.5 ? -1 : 1),
    }
    flakes.push(f)
    snow.add(mesh)
  }
  let dimTarget = 1
  let dim = 1

  // ── конфеті ─────────────────────────────────────────
  const COLORS = [0xc8372d, 0xf8f1e4, 0xf3c55e]
  const confettiMats = Object.values(CONFETTI_PATHS).flatMap((d) => {
    const tex = canvasTexture(shapeCanvas(d))
    return COLORS.map(
      (c) =>
        new THREE.MeshLambertMaterial({ map: tex, color: c, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }),
    )
  })
  const pieces: Piece[] = []
  const confettiGroup = new THREE.Group()
  scene.add(confettiGroup)

  const confetti = (n = 60, spread = 700): void => {
    const now = performance.now()
    for (let i = 0; i < Math.min(60, n); i++) {
      const mesh = new THREE.Mesh(plane, confettiMats[(i * 7) % confettiMats.length])
      const size = 10 + Math.random() * 12
      mesh.scale.set(size, size, 1)
      const p: Piece = {
        mesh,
        t0: now + Math.random() * spread,
        dur: 1500 + Math.random() * 1000,
        x0: (Math.random() - 0.5) * W,
        y0: H / 2 + 30,
        fall: H + 80,
        sway: 20 + Math.random() * 40,
        dir: Math.random() < 0.5 ? -1 : 1,
        rx: 4 + Math.random() * 8,
        ry: 3 + Math.random() * 6,
        rz: (Math.random() - 0.5) * 6,
      }
      mesh.position.set(p.x0, p.y0, Math.random() * 60 - 30)
      mesh.visible = false
      confettiGroup.add(mesh)
      pieces.push(p)
    }
  }

  // ── цикл ────────────────────────────────────────────
  let last = performance.now()
  const gate = frameGate()
  renderer.setAnimationLoop((t: number) => {
    if (!gate(t)) return
    const dt = Math.min(0.05, (t - last) / 1000)
    last = t
    const s = t / 1000

    dim += (dimTarget - dim) * 0.06
    for (const m of snowMats) m.opacity = dim

    for (const f of flakes) {
      const m = f.mesh
      m.position.y -= f.speed * dt
      if (m.position.y < -H / 2 - 60) {
        m.position.y = H / 2 + 60
        f.x0 = (Math.random() - 0.5) * W
      }
      m.position.x = f.x0 + Math.sin(s * f.swayFreq + f.phase) * f.swayAmp
      // паперове кружляння: хитається й крутиться в площині, але ніколи не стає ребром
      // (cos 0.5 · cos 0.75 ≈ 0.64 — завжди видно щонайменше ~⅔ сніжинки)
      m.rotation.x = Math.sin(s * f.spinX + f.phase) * 0.5
      m.rotation.y = Math.sin(s * Math.abs(f.spinY) + f.phase * 1.7) * 0.75
      m.rotation.z += f.spinY * 0.6 * dt + Math.sin(s * 0.7 + f.phase) * 0.004
    }

    for (let i = pieces.length - 1; i >= 0; i--) {
      const p = pieces[i]!
      const k = (t - p.t0) / p.dur
      if (k < 0) continue
      if (k >= 1) {
        confettiGroup.remove(p.mesh)
        pieces.splice(i, 1)
        continue
      }
      const m = p.mesh
      m.visible = true
      const e = k * (0.6 + 0.4 * k) // легке прискорення
      m.position.y = p.y0 - p.fall * e
      m.position.x = p.x0 + Math.sin(k * Math.PI * 2.2) * p.sway * p.dir
      m.rotation.set(k * p.rx, k * p.ry, k * p.rz)
    }

    renderer.render(scene, camera)
  })

  return {
    setSnowDim(d: boolean) {
      dimTarget = d ? 0.3 : 1
    },
    confetti,
    destroy() {
      window.removeEventListener('resize', resize)
      destroyRenderer(renderer)
      disposeTree(scene)
    },
  }
}

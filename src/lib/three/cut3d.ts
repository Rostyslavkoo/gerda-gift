// 3D-шматок на сцені різання: справжня паперова фігурка з товщиною.
// Після вирізання відклеюється від аркуша, піднімається з тінню, перевертається (фото на звороті)
// і злітає на гірлянду. Канвас більший за сцену, тож шматок може вилітати за її межі.
import { THREE, frameGate, createRenderer, fitCamera, destroyRenderer, disposeTree, canvasTexture, loadImage, shapesFromPath } from './util'
import { grain, paperShape, photoInShape } from './paperTex'
import { SHAPES } from '../shapes'
import type { Memory, ShapeId } from '../../content'

export interface Cut3DOptions {
  canvas: HTMLCanvasElement
  shape: ShapeId
  focus?: Memory['focus']
  /** межі канваса відносно сцени 300×300 (у тих самих одиницях) */
  bounds: { left: number; top: number; right: number; bottom: number }
  onContextLost?: () => void
}
export interface Cut3D {
  cut(): void
  lift(): void
  flip(): void
  flyAway(): void
  setPhoto(src: string): void
  destroy(): void
}

// роздільність текстури шматка: на телефоні він займає ~1000 фізичних пікселів, 512 давало «мило»
const TEX = 1024
const K = TEX / 300
const THICK = 2.6
const BORDER = 9 // кремовий бортик навколо фото на звороті

/** Контур у світових координатах: центр сцени (150,150) → 0, y угору; mirror — дзеркально по x. */
function worldShape(d: string, mirror: boolean): THREE.Shape[] {
  return shapesFromPath(d).map((s) => {
    const pts = s.getPoints(24).map((p) => new THREE.Vector2((mirror ? 150 - p.x : p.x - 150), 150 - p.y))
    return new THREE.Shape(pts)
  })
}

/** UV з позиції: (x,y) ∈ [−150,150] → [0,1]. */
function planarUV(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + 150) / 300
    uv[i * 2 + 1] = (pos.getY(i) + 150) / 300
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** Розмита тінь силуету (shadowBlur — працює і в старому Safari). */
function shadowCanvas(d: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  if (!ctx) return c
  const k = 256 / 300
  const off = 3000
  ctx.translate(-off, 0)
  ctx.scale(k, k)
  ctx.shadowColor = 'rgba(45,25,10,.7)'
  ctx.shadowBlur = 16 * k
  ctx.shadowOffsetX = off
  ctx.fillStyle = '#000'
  ctx.fill(new Path2D(d))
  return c
}

/** SVG-контур, віддзеркалений по x (для зворотної грані). */
function mirrorPath(d: string): string {
  // усі шляхи фігур — абсолютні M/L/C/A/Z; x ↦ 300 − x у кожній парі координат (дуги: прапор sweep інвертуємо)
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? []
  const out: string[] = []
  let cmd = ''
  let idx = 0
  for (const t of tokens) {
    if (/[A-Za-z]/.test(t)) {
      cmd = t
      idx = 0
      out.push(t)
      continue
    }
    const n = parseFloat(t)
    if (cmd === 'A') {
      // rx ry rot large sweep x y
      const k = idx % 7
      if (k === 4) out.push(String(1 - n))
      else if (k === 5) out.push(String(300 - n))
      else out.push(String(n))
    } else if (cmd === 'H') out.push(String(300 - n))
    else if (cmd === 'V') out.push(String(n))
    else out.push(idx % 2 === 0 ? String(300 - n) : String(n))
    idx++
  }
  return out.join(' ')
}

export async function mountCut3D(o: Cut3DOptions): Promise<Cut3D> {
  const { canvas, bounds } = o
  const def = SHAPES[o.shape]
  const cs = getComputedStyle(document.documentElement)
  const paper = cs.getPropertyValue('--paper').trim() || '#f8f1e4'
  const paper2 = cs.getPropertyValue('--paper-2').trim() || '#efe3cc'
  const g = await grain()

  const renderer = createRenderer(canvas, { alpha: true, maxDpr: 2 })
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(28, 1, 1, 10000)
  // калібровано: лице, повернуте до камери, має колір як HTML-папір (ambient + dir·cos ≈ π)
  scene.add(new THREE.AmbientLight(0xfff4e6, 1.95))
  const key = new THREE.DirectionalLight(0xfffaf0, 1.25)
  key.position.set(-0.35, 0.45, 1)
  scene.add(key)

  // ── текстури ───────────────────────────────────────
  const frontC = document.createElement('canvas')
  frontC.width = frontC.height = TEX
  const fctx = frontC.getContext('2d')
  if (fctx) paperShape(fctx, def.d, paper, g, K)
  const backPath = mirrorPath(def.d)
  const backC = document.createElement('canvas')
  backC.width = backC.height = TEX
  const backBox = { x: 300 - def.box.x - def.box.w, y: def.box.y, w: def.box.w, h: def.box.h }
  const drawBack = (img: HTMLImageElement | null): void => {
    const ctx = backC.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, TEX, TEX)
    paperShape(ctx, backPath, paper, g, K)
    if (img) {
      photoInShape(ctx, backPath, backBox, img, o.focus, K)
      // кремовий бортик усередину контуру
      ctx.save()
      ctx.scale(K, K)
      const p = new Path2D(backPath)
      ctx.clip(p)
      ctx.strokeStyle = paper
      ctx.lineWidth = BORDER * 2
      ctx.lineJoin = 'round'
      ctx.stroke(p)
      ctx.strokeStyle = 'rgba(59,43,37,.16)'
      ctx.lineWidth = 1
      ctx.stroke(p)
      ctx.restore()
    }
  }
  drawBack(null)
  const frontTex = canvasTexture(frontC)
  const backTex = canvasTexture(backC)

  // ── шматок ─────────────────────────────────────────
  const piece = new THREE.Group() // поза: позиція/нахил/переворот
  const front = new THREE.ShapeGeometry(worldShape(def.d, false), 24)
  planarUV(front)
  const back = new THREE.ShapeGeometry(worldShape(def.d, true), 24)
  planarUV(back)
  const matFront = new THREE.MeshLambertMaterial({ map: frontTex, transparent: true })
  const matBack = new THREE.MeshLambertMaterial({ map: backTex, transparent: true })
  const fm = new THREE.Mesh(front, matFront)
  fm.position.z = THICK / 2
  const bm = new THREE.Mesh(back, matBack)
  bm.rotation.y = Math.PI
  bm.position.z = -THICK / 2
  // торець: видно товщину паперу, коли шматок нахиляється
  const edgeGeo = new THREE.ExtrudeGeometry(worldShape(def.d, false), { depth: THICK, bevelEnabled: false, curveSegments: 24 })
  edgeGeo.translate(0, 0, -THICK / 2)
  const hidden = new THREE.MeshBasicMaterial({ visible: false })
  const matEdge = new THREE.MeshLambertMaterial({ color: paper2, transparent: true })
  const edge = new THREE.Mesh(edgeGeo, [hidden, matEdge])
  piece.add(edge, fm, bm)
  piece.visible = false
  scene.add(piece)

  const matShadow = new THREE.MeshBasicMaterial({ map: canvasTexture(shadowCanvas(def.d)), transparent: true, depthWrite: false, opacity: 0 })
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), matShadow)
  shadow.renderOrder = -1
  shadow.visible = false
  scene.add(shadow)

  // ── камера під розмір канваса ───────────────────────
  const bw = bounds.right - bounds.left
  const bh = bounds.bottom - bounds.top
  const ccx = (bounds.left + bounds.right) / 2 - 150
  const ccy = 150 - (bounds.top + bounds.bottom) / 2
  const resize = (): void => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    fitCamera(camera, bw, bh, ccx, ccy)
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)

  // ── таймлайн ───────────────────────────────────────
  let tCut = 0
  let tLift = 0
  let tFlip = 0
  let tFly = 0
  const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
  const backOut = (t: number): number => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2
  const inOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

  let rendered = false
  // після перевороту шматок лише ледь «дихає»: на телефоні досить 30 кадрів
  const gate = frameGate()
  renderer.setAnimationLoop((t: number) => {
    if (!tCut) {
      if (!rendered) renderer.render(scene, camera)
      rendered = true
      return
    }
    if (tFlip && t - tFlip > 1400 && !tFly && !gate(t)) return
    const s = t / 1000
    const L = tLift ? backOut(clamp01((t - tLift) / 450)) : 0
    const peel = tLift ? Math.sin(Math.PI * clamp01((t - tLift) / 650)) : 0
    const Fr = tFlip ? clamp01((t - tFlip) / 800) : 0
    const F = inOut(Fr)
    const Y = tFly ? clamp01((t - tFly) / 400) : 0
    const Yi = Y * Y

    // підняття: як у 2D-версії (зсув 3%/−6%, −3°, ×1.04) + справжня висота й «відклеювання»
    let x = 9 * L
    let y = 18 * L + 640 * Yi
    let z = 34 * L + 70 * Math.sin(Math.PI * F) + 160 * Yi
    let rx = -0.32 * peel + 0.1 * Math.sin(Math.PI * F)
    let ry = Math.PI * F
    let rz = THREE.MathUtils.degToRad(-3) * L + 0.5 * Yi
    // після перевороту — легке «дихання» в повітрі
    if (Fr >= 1 && !tFly) {
      const k = clamp01((t - tFlip - 800) / 600)
      rx += 0.06 * Math.sin(s * 1.3) * k
      ry += 0.09 * Math.sin(s * 0.9) * k
      z += 3 * Math.sin(s * 1.7) * k
    }
    const sc = (1 + 0.04 * L) * (1 - 0.45 * Y)
    piece.position.set(x, y, z)
    piece.rotation.set(rx, ry, rz)
    piece.scale.setScalar(sc)
    const op = 1 - clamp01((Y - 0.25) / 0.75)
    matFront.opacity = matBack.opacity = matEdge.opacity = op

    // тінь на аркуші: що вище шматок — то далі й м'якше
    const hgt = z
    shadow.position.set(x + hgt * 0.12, y - 6 - hgt * 0.22, 0)
    shadow.rotation.z = rz
    shadow.scale.set(sc * (1 + hgt / 500) * Math.max(0.06, Math.abs(Math.cos(ry))), sc * (1 + hgt / 500), 1)
    matShadow.opacity = Math.min(0.75, hgt / 30) * (1 - hgt / 600) * op * (1 - Y)
    renderer.render(scene, camera)
  })

  const onLost = (e: Event): void => {
    e.preventDefault()
    o.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  const cut = (): void => {
    if (tCut) return
    tCut = performance.now()
    piece.visible = true
    shadow.visible = true
  }
  return {
    cut,
    lift() {
      cut()
      tLift = performance.now()
    },
    flip() {
      tFlip = performance.now()
    },
    flyAway() {
      tFly = performance.now()
    },
    setPhoto(src: string) {
      if (!src) return
      void loadImage(src)
        .then((img) => {
          drawBack(img)
          backTex.needsUpdate = true
        })
        .catch(() => undefined)
    },
    destroy() {
      ro.disconnect()
      canvas.removeEventListener('webglcontextlost', onLost)
      destroyRenderer(renderer)
      disposeTree(scene)
    },
  }
}

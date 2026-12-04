// 3D-гірлянда: шнурок у просторі (середина провисає до глядача, кінці йдуть углиб),
// паперові картки з товщиною (фото спереду, плівковий штамп дати ззаду) на прищіпках,
// теплі лампочки, м'які тіні на стіні. Тап — фото, тягнути — крутити, наведення — картка підіймається.
import { THREE, frameGate, createRenderer, fitCamera, destroyRenderer, disposeTree, canvasTexture, loadImage } from './util'
import { grain, paperShape } from './paperTex'
import { SHAPES } from '../shapes'
import { subscribeParallax } from '../parallax'
import type { Memory, ShapeId } from '../../content'

export interface GarlandMemory3D {
  shape: ShapeId
  focus?: Memory['focus']
  date?: string
  sway: { dur: number; delay: number }
}
export interface GarlandRow3D {
  /** нитка в координатах області (px): кінці на висоті y0, контрольна точка кривої — cy */
  y0: number
  cy: number
  items: { i: number; x: number; order: number; drop: number }[]
}
export interface GarlandLayout3D {
  w: number
  h: number
  size: number
  rows: GarlandRow3D[]
}
export interface Garland3D {
  setLayout(l: GarlandLayout3D): void
  setPhoto(i: number, src: string): void
  focus(i: number | null): void
  destroy(): void
}
export interface Garland3DOptions {
  canvas: HTMLCanvasElement
  memories: GarlandMemory3D[]
  onOpen: (i: number) => void
  onContextLost?: () => void
}

const ALLOW = 14
const TEX = 768
const K = TEX / 300
const THICK = 2.4
// стіна позаду (глибина залежить від розміру фігурок — щоб тіні не відлітали надто далеко)
let WALL_Z = -230
// напрям світла (куди летять промені): згори-ліворуч-спереду → тіні вниз-праворуч на стіні
const LIGHT = { x: 0.2, y: -0.34 }

function stampText(date?: string): string {
  if (!date) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)
  return m ? `'${m[1]!.slice(2)} ${m[2]} ${m[3]}` : ''
}

/** Лице: папір із припуском + фото в контурі. */
function drawFront(c: HTMLCanvasElement, m: GarlandMemory3D, paper: string, g: HTMLImageElement | null, img: HTMLImageElement | null): void {
  const ctx = c.getContext('2d')
  if (!ctx) return
  const def = SHAPES[m.shape]
  ctx.clearRect(0, 0, TEX, TEX)
  paperShape(ctx, def.d, paper, g, K, ALLOW * 2)
  const p = new Path2D(def.d)
  ctx.save()
  ctx.scale(K, K)
  if (img) {
    ctx.save()
    ctx.clip(p)
    const { x, y, w, h } = def.box
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    const dw = img.naturalWidth * s
    const dh = img.naturalHeight * s
    const ay = m.focus === 'top' ? 0 : m.focus === 'bottom' ? 1 : 0.5
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * ay, dw, dh)
    ctx.restore()
  }
  ctx.strokeStyle = 'rgba(59,43,37,.18)'
  ctx.lineWidth = 1
  ctx.stroke(p)
  ctx.restore()
}

/** Зворот: дзеркальний силует паперу + плівковий штамп дати (не дзеркальний). */
function drawBack(m: GarlandMemory3D, paper: string, g: HTMLImageElement | null, stampColor: string, stampFont: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = TEX
  const ctx = c.getContext('2d')
  if (!ctx) return c
  ctx.save()
  ctx.translate(TEX, 0)
  ctx.scale(-1, 1)
  paperShape(ctx, SHAPES[m.shape].d, paper, g, K, ALLOW * 2)
  ctx.restore()
  const text = stampText(m.date)
  if (text) {
    const b = SHAPES[m.shape].box
    const cx = (300 - (b.x + b.w / 2)) * K
    const cy = (b.y + b.h * 0.58) * K
    ctx.font = `bold ${Math.round(26 * K)}px ${stampFont}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = stampColor
    ctx.shadowColor = 'rgba(255,120,30,.75)'
    ctx.shadowBlur = 8 * K
    ctx.fillText(text, cx, cy)
    ctx.shadowBlur = 3 * K
    ctx.fillText(text, cx, cy)
  }
  return c
}

/** Силует (для торця й тіні): колір + розмиття. */
function silhouette(m: GarlandMemory3D, color: string, size: number, blur = 0): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) return c
  const k = size / 300
  const p = new Path2D(SHAPES[m.shape].d)
  const off = blur ? 4000 : 0
  // з розмиттям малюємо на 80% розміру, щоб тінь не обрізалась краєм канваса (площина тіні — ×1.25)
  const fit = blur ? 0.8 : 1
  ctx.translate(-off + (size * (1 - fit)) / 2, (size * (1 - fit)) / 2)
  ctx.scale(k * fit, k * fit)
  if (blur) {
    ctx.shadowColor = color
    ctx.shadowBlur = blur * k
    ctx.shadowOffsetX = off
  }
  ctx.fillStyle = blur ? '#000' : color
  ctx.strokeStyle = blur ? '#000' : color
  ctx.lineWidth = ALLOW * 2
  ctx.lineJoin = 'round'
  ctx.fill(p)
  ctx.stroke(p)
  return c
}

/** Маска для влучання (64×64): чи потрапив тап у папір, а не в прозорий кут картки. */
function hitMask(m: GarlandMemory3D): Uint8ClampedArray {
  const c = silhouette(m, '#000', 64)
  return c.getContext('2d')?.getImageData(0, 0, 64, 64).data ?? new Uint8ClampedArray(64 * 64 * 4)
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  if (ctx) {
    const gr = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    gr.addColorStop(0, 'rgba(255,226,150,1)')
    gr.addColorStop(0.25, 'rgba(255,200,110,.55)')
    gr.addColorStop(1, 'rgba(255,180,80,0)')
    ctx.fillStyle = gr
    ctx.fillRect(0, 0, 64, 64)
  }
  return canvasTexture(c)
}

interface Card {
  i: number
  pivot: THREE.Group // точка на шнурку
  sway: THREE.Group // гойдання навколо неї
  string: THREE.Mesh
  pin: THREE.Group
  card: THREE.Group // обертання навколо вертикалі
  hit: THREE.Mesh
  shadow: THREE.Mesh
  shadowMat: THREE.MeshBasicMaterial
  front: HTMLCanvasElement
  frontTex: THREE.CanvasTexture
  mask: Uint8ClampedArray
  rotY: number
  vel: number
  lift: number
  phase: number
  dropAt: number
  placed: boolean
}

export async function mountGarland3D(o: Garland3DOptions): Promise<Garland3D> {
  const { canvas, memories } = o
  const cs = getComputedStyle(document.documentElement)
  const v = (n: string, f: string): string => cs.getPropertyValue(n).trim() || f
  const paper = v('--paper', '#f8f1e4')
  const paperEdge = '#d9ccb2'
  const kraft = v('--kraft', '#c69c6d')
  const kraftDeep = v('--kraft-deep', '#a87d50')
  const stamp = v('--stamp', '#ff8f2e')
  const stampFont = v('--font-stamp', 'ui-monospace, monospace')
  const g = await grain()

  const renderer = createRenderer(canvas, { alpha: true, maxDpr: 2 })
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 20000)
  scene.add(new THREE.AmbientLight(0xfff1dc, 1.95))
  const key = new THREE.DirectionalLight(0xfff6e8, 1.3)
  key.position.set(-LIGHT.x, -LIGHT.y, 1)
  scene.add(key)

  const plane = new THREE.PlaneGeometry(1, 1)
  const box = new THREE.BoxGeometry(1, 1, 1)
  const cordMat = new THREE.MeshLambertMaterial({ color: paper })
  const cordShadowMat = new THREE.MeshBasicMaterial({ color: 0x05081a, transparent: true, opacity: 0.11, depthWrite: false })
  const pinMat = new THREE.MeshLambertMaterial({ color: kraft })
  const pinDarkMat = new THREE.MeshLambertMaterial({ color: kraftDeep })
  const springMat = new THREE.MeshLambertMaterial({ color: 0xa7aeb6 })
  const stringMat = new THREE.MeshBasicMaterial({ color: paper })

  // ── картки ─────────────────────────────────────────
  const cards: Card[] = memories.map((m, i) => {
    const pivot = new THREE.Group()
    const sway = new THREE.Group()
    pivot.add(sway)

    const string = new THREE.Mesh(plane, stringMat)
    sway.add(string)

    // прищіпка: дві дерев'яні половинки й пружинка
    const pin = new THREE.Group()
    const halfA = new THREE.Mesh(box, pinMat)
    halfA.scale.set(0.42, 1, 0.42)
    halfA.position.set(0, 0, 0.23)
    const halfB = new THREE.Mesh(box, pinDarkMat)
    halfB.scale.set(0.42, 1, 0.42)
    halfB.position.set(0, 0, -0.23)
    const spring = new THREE.Mesh(box, springMat)
    spring.scale.set(0.5, 0.12, 1.05)
    spring.position.y = 0.12
    pin.add(halfA, halfB, spring)
    sway.add(pin)

    const card = new THREE.Group()
    const front = document.createElement('canvas')
    front.width = front.height = TEX
    drawFront(front, m, paper, g, null)
    const frontTex = canvasTexture(front)
    const backTex = canvasTexture(drawBack(m, paper, g, stamp, stampFont))
    const edgeTex = canvasTexture(silhouette(m, paperEdge, 256))
    const face = (map: THREE.Texture): THREE.MeshLambertMaterial =>
      new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.5 })
    const f = new THREE.Mesh(plane, face(frontTex))
    f.position.z = THICK / 2
    const b = new THREE.Mesh(plane, face(backTex))
    b.rotation.y = Math.PI
    b.position.z = -THICK / 2
    card.add(f, b)
    // торець: кілька шарів силуету між гранями — видно товщину, коли картка повертається
    const edgeMat = new THREE.MeshLambertMaterial({ map: edgeTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })
    for (const z of [-0.8, 0, 0.8]) {
      const e = new THREE.Mesh(plane, edgeMat)
      e.position.z = (z * THICK) / 2
      card.add(e)
    }
    // невидима площина для влучання (colorWrite: false — не малюється, але raycast її бачить)
    const hit = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }))
    card.add(hit)
    sway.add(card)

    const shadowMat = new THREE.MeshBasicMaterial({
      map: canvasTexture(silhouette(m, 'rgba(5,8,26,.85)', 256, 16)),
      transparent: true,
      depthWrite: false,
      opacity: 0.3,
    })
    const shadow = new THREE.Mesh(plane, shadowMat)
    shadow.renderOrder = -2
    scene.add(shadow)

    scene.add(pivot)
    pivot.visible = false
    shadow.visible = false
    return {
      i, pivot, sway, string, pin, card, hit, shadow, shadowMat, front, frontTex,
      mask: hitMask(m), rotY: 0, vel: 0, lift: 0, phase: i * 1.7, dropAt: 0, placed: false,
    }
  })

  // ── шнурки й лампочки (перебудовуються при зміні розмітки) ──
  const cordGroup = new THREE.Group()
  scene.add(cordGroup)
  const glowTex = glowTexture()
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2a0 })
  const bulbGeo = new THREE.SphereGeometry(1, 12, 8)
  const socketMat = new THREE.MeshLambertMaterial({ color: 0x2d3a2a })
  interface Bulb { glow: THREE.Sprite; mat: THREE.SpriteMaterial; phase: number; at: number }
  let bulbs: Bulb[] = []

  let W = 1
  let H = 1
  let dist = 1000
  let size = 100
  let laidOut = false

  /** Екранна точка області (px) на глибині z → світові координати (базова камера). */
  const unproject = (sx: number, sy: number, z: number): THREE.Vector3 => {
    const k = (dist - z) / dist
    return new THREE.Vector3((sx - W / 2) * k, (H / 2 - sy) * k, z)
  }

  const clearCords = (): void => {
    for (const c of [...cordGroup.children]) {
      cordGroup.remove(c)
      const mesh = c as THREE.Mesh
      if (mesh.geometry && mesh.geometry !== bulbGeo) mesh.geometry.dispose()
      const sp = c as THREE.Sprite
      if (sp.isSprite) (sp.material as THREE.SpriteMaterial).dispose()
    }
    bulbs = []
  }

  const setLayout = (l: GarlandLayout3D): void => {
    W = l.w
    H = l.h
    size = l.size
    renderer.setSize(W, H, false)
    dist = fitCamera(camera, W, H)
    camera.far = dist * 6
    camera.updateProjectionMatrix()
    clearCords()

    WALL_Z = -Math.max(120, size * 1.05)
    const zEnd = WALL_Z + 30 // кінці шнурка пришпилені майже до стіни
    const zMid = size * 0.28 // середина провисає до глядача
    const now = performance.now()
    let bulbOrder = 0

    for (const row of l.rows) {
      const point = (t: number): THREE.Vector3 => {
        const sx = -40 + t * (W + 80)
        const sy = (1 - t) ** 2 * row.y0 + 2 * (1 - t) * t * row.cy + t ** 2 * row.y0
        const z = zEnd + (zMid - zEnd) * 4 * t * (1 - t)
        return unproject(sx, sy, z)
      }
      const samples: THREE.Vector3[] = []
      for (let k = 0; k <= 48; k++) samples.push(point(k / 48))
      const curve = new THREE.CatmullRomCurve3(samples)
      const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 1.1, 6), cordMat)
      cordGroup.add(cord)
      // тінь шнурка на стіні
      const shadowPts = samples.map((p) => {
        const d = p.z - WALL_Z
        return new THREE.Vector3(p.x + LIGHT.x * d, p.y + LIGHT.y * d, WALL_Z + 1)
      })
      const cordShadow = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(shadowPts), 160, 3.2, 5), cordShadowMat)
      cordShadow.renderOrder = -3
      cordGroup.add(cordShadow)

      // картки
      const ts: number[] = []
      for (const it of row.items) {
        const c = cards[it.i]
        const m = memories[it.i]
        if (!c || !m) continue
        const t = (it.x + 40) / (W + 80)
        ts.push(t)
        const p = point(t)
        c.pivot.position.copy(p)
        const s = size / 300
        const pinH = Math.max(18, size * 0.17)
        const pinW = pinH * 0.36
        c.pin.scale.set(pinW / 0.42, pinH, pinW / 0.42)
        // нитка між шнурком і прищіпкою (різна довжина — фігурки висять «вразбрід»)
        const drop = it.drop * size
        c.string.scale.set(1.4, drop + 2, 1)
        c.string.position.set(0, -(drop + 2) / 2, -0.5)
        c.string.visible = drop > 1
        c.pin.position.set(0, -drop - pinH * 0.42, 0)
        const hang = SHAPES[m.shape].hangY
        const attach = -drop - pinH * 0.72
        c.card.scale.set(size, size, 1)
        c.card.position.set(0, attach - (150 - (hang - ALLOW)) * s, 0)
        if (!c.placed) {
          c.placed = true
          c.dropAt = now + it.order * 140
        }
        c.pivot.visible = true
        c.shadow.visible = true
      }

      // лампочки: між картками й біля країв, не впритул до прищіпок
      const all = [0, ...ts.sort((a, b) => a - b), 1]
      for (let k = 0; k < all.length - 1; k++) {
        const a = all[k]!
        const b = all[k + 1]!
        const gap = b - a
        const n = gap > 0.2 ? 2 : gap > 0.09 ? 1 : 0
        for (let j = 1; j <= n; j++) {
          const t = a + (gap * j) / (n + 1)
          if (t < 0.03 || t > 0.97) continue
          const p = point(t)
          const r = Math.max(3, size * 0.026)
          const socket = new THREE.Mesh(box, socketMat)
          socket.scale.set(r * 1.1, r * 1.3, r * 1.1)
          socket.position.set(p.x, p.y - r * 0.7, p.z)
          const bulb = new THREE.Mesh(bulbGeo, bulbMat)
          bulb.scale.set(r, r * 1.35, r)
          bulb.position.set(p.x, p.y - r * 2.1, p.z)
          const mat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 })
          const glow = new THREE.Sprite(mat)
          glow.scale.setScalar(r * 11)
          glow.position.copy(bulb.position)
          cordGroup.add(socket, bulb, glow)
          bulbs.push({ glow, mat, phase: (bulbOrder * 2.39) % (Math.PI * 2), at: now + 300 + row.items.length * 140 + bulbOrder * 90 })
          bulbOrder++
        }
      }
    }
    laidOut = true
  }

  const setPhoto = (i: number, src: string): void => {
    const c = cards[i]
    const m = memories[i]
    if (!c || !m || !src) return
    void loadImage(src)
      .then((img) => {
        drawFront(c.front, m, paper, g, img)
        c.frontTex.needsUpdate = true
      })
      .catch(() => undefined)
  }

  // ── влучання, наведення, обертання пальцем ─────────
  const ray = new THREE.Raycaster()
  const ndc = new THREE.Vector2()
  const pick = (clientX: number, clientY: number): Card | null => {
    const r = canvas.getBoundingClientRect()
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const hits = ray.intersectObjects(cards.filter((c) => c.pivot.visible).map((c) => c.hit), false)
    for (const h of hits) {
      const c = cards.find((x) => x.hit === h.object)
      if (!c || !h.uv) continue
      const px = Math.min(63, Math.max(0, Math.floor(h.uv.x * 64)))
      const py = Math.min(63, Math.max(0, Math.floor((1 - h.uv.y) * 64)))
      if ((c.mask[(py * 64 + px) * 4 + 3] ?? 0) > 60) return c
    }
    return null
  }

  let hovered: Card | null = null
  let focused: Card | null = null
  let drag: { id: number; card: Card; x: number; moved: number } | null = null
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches

  const onDown = (e: PointerEvent): void => {
    if (!e.isPrimary) return
    const c = pick(e.clientX, e.clientY)
    if (!c) return
    drag = { id: e.pointerId, card: c, x: e.clientX, moved: 0 }
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }
  const onMove = (e: PointerEvent): void => {
    if (drag && drag.id === e.pointerId) {
      const dx = e.clientX - drag.x
      drag.x = e.clientX
      drag.moved += Math.abs(dx)
      if (drag.moved > 6) drag.card.vel = Math.max(-16, Math.min(16, drag.card.vel + dx * 0.32))
      return
    }
    if (fine) {
      hovered = pick(e.clientX, e.clientY)
      canvas.style.cursor = hovered ? 'pointer' : ''
    }
  }
  // відкриваємо на click, а не на pointerup: інакше на телефоні синтетичний click після дотику
  // влучає у щойно відкритий лайтбокс і одразу його закриває
  let tapped: Card | null = null
  const onUp = (e: PointerEvent): void => {
    if (!drag || drag.id !== e.pointerId) return
    const d = drag
    drag = null
    tapped = d.moved <= 10 ? d.card : null
  }
  const onClick = (e: MouseEvent): void => {
    const c = tapped
    tapped = null
    if (c && pick(e.clientX, e.clientY) === c) o.onOpen(c.i)
  }
  const onLeave = (): void => {
    hovered = null
    canvas.style.cursor = ''
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('click', onClick)

  // ── камера: легкий паралакс (палець/нахил/дрейф) — видно глибину шнурка й тіней ──
  let px = 0
  let py = 0
  const unsub = subscribeParallax((x, y) => {
    px = x
    py = y
  })

  const backOut = (t: number): number => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2
  const tmp = new THREE.Vector3()
  let last = performance.now()
  // на телефоні 30 кадрів, поки ніхто не крутить картку пальцем; під пальцем — повна частота
  const gate = frameGate()
  renderer.setAnimationLoop((t: number) => {
    if (!laidOut) return
    if (!drag && !gate(t)) return
    const dt = Math.min(0.05, (t - last) / 1000)
    last = t
    const s = t / 1000
    camera.position.set(px * 55, -py * 30 + 10, dist)
    camera.lookAt(0, 0, -60)

    for (const c of cards) {
      if (!c.pivot.visible) continue
      const m = memories[c.i]!
      // падіння згори з перескоком
      const k = Math.min(1, Math.max(0, (t - c.dropAt) / 800))
      c.sway.position.y = (1 - backOut(k)) * H * 0.8
      c.sway.visible = t >= c.dropAt
      c.shadow.visible = c.sway.visible
      // гойдання на шнурку: убік і трохи вперед-назад
      const ph = ((s - m.sway.delay) / m.sway.dur) * Math.PI * 2
      c.sway.rotation.z = THREE.MathUtils.degToRad(3.5) * Math.sin(ph)
      c.sway.rotation.x = 0.07 * Math.sin(ph * 0.7 + c.phase)
      // обертання картки: інерція від пальця, потім повертається лицем і ледь похитується
      c.vel *= Math.pow(0.12, dt)
      c.rotY += c.vel * dt
      if (Math.abs(c.vel) < 0.4) {
        const target = Math.round(c.rotY / (Math.PI * 2)) * Math.PI * 2 + Math.sin(s * 0.5 + c.phase) * 0.42
        c.rotY += (target - c.rotY) * Math.min(1, dt * 2.2)
      }
      c.card.rotation.y = c.rotY
      // наведення / фокус: картка підходить ближче
      const want = c === hovered || c === focused ? 1 : 0
      c.lift += (want - c.lift) * Math.min(1, dt * 9)
      c.card.position.z = c.lift * 34
      const sc = size * (1 + c.lift * 0.05)
      c.card.scale.set(sc, sc, 1)

      // тінь на стіні: проєкція центру картки вздовж світла
      c.card.getWorldPosition(tmp)
      const d = tmp.z - WALL_Z
      c.shadow.position.set(tmp.x + LIGHT.x * d, tmp.y + LIGHT.y * d, WALL_Z)
      c.shadow.rotation.z = c.sway.rotation.z
      const ws = (size * 1.06 * (1 + c.lift * 0.05)) / 0.8
      c.shadow.scale.set(ws * Math.max(0.05, Math.abs(Math.cos(c.rotY))), ws, 1)
      c.shadowMat.opacity = 0.26 * k
    }

    for (const b of bulbs) {
      const on = Math.min(1, Math.max(0, (t - b.at) / 400))
      b.mat.opacity = on * (0.62 + 0.3 * Math.sin(s * 1.6 + b.phase) + 0.08 * Math.sin(s * 5.3 + b.phase * 2))
    }
    renderer.render(scene, camera)
  })

  const onLost = (e: Event): void => {
    e.preventDefault()
    o.onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  return {
    setLayout,
    setPhoto,
    focus(i) {
      focused = i === null ? null : (cards[i] ?? null)
    },
    destroy() {
      unsub()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('click', onClick)
      canvas.removeEventListener('webglcontextlost', onLost)
      clearCords()
      destroyRenderer(renderer)
      disposeTree(scene)
    },
  }
}

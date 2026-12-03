// 3D-гірлянда: фігурки — тонкі паперові картки (фото спереду, папір ззаду) на нитці з прищіпкою.
// Розкладка приходить готова з GarlandScene (у пікселях), площина z=0 збігається з HTML.
import { THREE, createRenderer, fitCamera, destroyRenderer, disposeTree, canvasTexture, loadImage } from './util'
import { getGrainUrl } from '../paper'
import { SHAPES } from '../shapes'
import type { Memory, ShapeId } from '../../content'

export interface GarlandItem3D {
  i: number
  x: number
  y: number
  pin: number
  size: number
  order: number
}
export interface GarlandMemory3D {
  shape: ShapeId
  focus?: Memory['focus']
  sway: { dur: number; delay: number }
}
export interface Garland3D {
  setLayout(w: number, h: number, items: GarlandItem3D[]): void
  setPhoto(i: number, src: string): void
  spin(i: number, velocity: number): void
  destroy(): void
}

const ALLOW = 14
const TEX = 512
const K = TEX / 300

let grainImg: Promise<HTMLImageElement | null> | null = null
const grain = (): Promise<HTMLImageElement | null> => {
  grainImg ??= getGrainUrl().then((u) => (u ? loadImage(u).catch(() => null) : null))
  return grainImg
}

function paperShape(ctx: CanvasRenderingContext2D, d: string, color: string, g: HTMLImageElement | null): void {
  const p = new Path2D(d)
  ctx.save()
  ctx.scale(K, K)
  ctx.fillStyle = color
  ctx.strokeStyle = color
  ctx.lineWidth = ALLOW * 2
  ctx.lineJoin = 'round'
  ctx.fill(p)
  ctx.stroke(p)
  if (g) {
    ctx.globalCompositeOperation = 'multiply'
    ctx.globalAlpha = 0.38
    const pat = ctx.createPattern(g, 'repeat')
    if (pat) {
      ctx.fillStyle = pat
      ctx.strokeStyle = pat
      ctx.fill(p)
      ctx.stroke(p)
    }
  }
  ctx.restore()
}

function drawFront(c: HTMLCanvasElement, m: GarlandMemory3D, paper: string, g: HTMLImageElement | null, img: HTMLImageElement | null): void {
  const ctx = c.getContext('2d')
  if (!ctx) return
  const def = SHAPES[m.shape]
  ctx.clearRect(0, 0, TEX, TEX)
  paperShape(ctx, def.d, paper, g)
  const p = new Path2D(def.d)
  ctx.save()
  ctx.scale(K, K)
  if (img) {
    ctx.save()
    ctx.clip(p)
    // slice у коробку фігури з вирівнюванням за focus
    const { x, y, w, h } = def.box
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    const dw = img.naturalWidth * s
    const dh = img.naturalHeight * s
    const ay = m.focus === 'top' ? 0 : m.focus === 'bottom' ? 1 : 0.5
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * ay, dw, dh)
    ctx.restore()
  }
  ctx.strokeStyle = 'rgba(59,43,37,.18)'
  ctx.lineWidth = 1
  ctx.stroke(p)
  ctx.restore()
}

function drawBack(m: GarlandMemory3D, paper: string, g: HTMLImageElement | null): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = TEX
  const ctx = c.getContext('2d')
  if (!ctx) return c
  // дзеркально: з тилу силует має збігатися з лицем
  ctx.translate(TEX, 0)
  ctx.scale(-1, 1)
  paperShape(ctx, SHAPES[m.shape].d, paper, g)
  return c
}

/** Розмита тінь силуету (shadowBlur замість ctx.filter — той у старому Safari не працює). */
function drawShadow(m: GarlandMemory3D): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = TEX / 2
  const ctx = c.getContext('2d')
  if (!ctx) return c
  const k = TEX / 2 / 300
  const off = 2000
  ctx.translate(-off, 0)
  ctx.scale(k, k)
  ctx.shadowColor = 'rgba(8,10,28,.55)'
  ctx.shadowBlur = 14 * k
  ctx.shadowOffsetX = off
  const p = new Path2D(SHAPES[m.shape].d)
  ctx.fillStyle = '#000'
  ctx.strokeStyle = '#000'
  ctx.lineWidth = ALLOW * 2
  ctx.lineJoin = 'round'
  ctx.fill(p)
  ctx.stroke(p)
  return c
}

interface Node {
  pivot: THREE.Group
  sway: THREE.Group
  card: THREE.Group
  shadow: THREE.Mesh
  string: THREE.Mesh
  pin: THREE.Group
  front: HTMLCanvasElement
  frontTex: THREE.CanvasTexture
  rotY: number
  vel: number
  phase: number
  dropAt: number
  placed: boolean
}

export async function mountGarland3D(
  canvas: HTMLCanvasElement,
  memories: GarlandMemory3D[],
  onContextLost?: () => void,
): Promise<Garland3D> {
  const cs = getComputedStyle(document.documentElement)
  const paper = cs.getPropertyValue('--paper').trim() || '#f8f1e4'
  const kraft = cs.getPropertyValue('--kraft').trim() || '#c69c6d'
  const kraftDeep = cs.getPropertyValue('--kraft-deep').trim() || '#a87d50'
  const g = await grain()

  const renderer = createRenderer(canvas, { alpha: true, maxDpr: 2 })
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 10000)
  scene.add(new THREE.AmbientLight(0xfff1dc, 2.1))
  const key = new THREE.DirectionalLight(0xfff6e8, 1.25)
  key.position.set(-0.5, 0.8, 1)
  scene.add(key)

  const plane = new THREE.PlaneGeometry(1, 1)
  const stringMat = new THREE.MeshBasicMaterial({ color: paper })
  const pinMat = new THREE.MeshLambertMaterial({ color: kraft })
  const pinLineMat = new THREE.MeshBasicMaterial({ color: kraftDeep })
  const springMat = new THREE.MeshLambertMaterial({ color: 0x9aa1a8 })
  const box = new THREE.BoxGeometry(1, 1, 1)

  const nodes: Node[] = memories.map((m, i) => {
    const pivot = new THREE.Group()
    const sway = new THREE.Group()
    pivot.add(sway)

    const string = new THREE.Mesh(plane, stringMat)
    sway.add(string)

    const pin = new THREE.Group()
    const body = new THREE.Mesh(box, pinMat)
    body.scale.set(8, 24, 4)
    const line = new THREE.Mesh(plane, pinLineMat)
    line.scale.set(0.9, 21, 1)
    line.position.z = 2.05
    const spring = new THREE.Mesh(box, springMat)
    spring.scale.set(9.2, 3, 4.6)
    spring.position.y = 24 / 2 - 10.5
    pin.add(body, line, spring)
    sway.add(pin)

    const front = document.createElement('canvas')
    front.width = front.height = TEX
    drawFront(front, m, paper, g, null)
    const frontTex = canvasTexture(front)
    const backTex = canvasTexture(drawBack(m, paper, g))
    const mat = (map: THREE.Texture): THREE.MeshLambertMaterial =>
      new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.5, side: THREE.FrontSide })
    const card = new THREE.Group()
    const f = new THREE.Mesh(plane, mat(frontTex))
    f.position.z = 0.8
    const b = new THREE.Mesh(plane, mat(backTex))
    b.rotation.y = Math.PI
    b.position.z = -0.8
    card.add(f, b)
    sway.add(card)

    const shadow = new THREE.Mesh(
      plane,
      new THREE.MeshBasicMaterial({ map: canvasTexture(drawShadow(m)), transparent: true, depthWrite: false, opacity: 0.6 }),
    )
    shadow.renderOrder = -1
    sway.add(shadow)

    scene.add(pivot)
    pivot.visible = false
    return {
      pivot, sway, card, shadow, string, pin, front, frontTex,
      rotY: 0, vel: 0, phase: i * 1.7, dropAt: 0, placed: false,
    }
  })

  let W = 1
  let H = 1
  let items: GarlandItem3D[] = []

  const setLayout = (w: number, h: number, list: GarlandItem3D[]): void => {
    W = w
    H = h
    items = list
    renderer.setSize(w, h, false)
    fitCamera(camera, w, h)
    const now = performance.now()
    for (const it of list) {
      const n = nodes[it.i]
      const m = memories[it.i]
      if (!n || !m) continue
      const s = it.size / 300
      const hang = SHAPES[m.shape].hangY
      n.pivot.position.set(it.x - W / 2, H / 2 - it.y, 0)
      const strLen = it.pin + it.size * 0.03
      n.string.scale.set(1.5, strLen, 1)
      n.string.position.set(0, -strLen / 2, -1.5)
      const pinH = Math.max(16, it.size * 0.16)
      n.pin.scale.setScalar(pinH / 24)
      n.pin.position.set(0, -(it.pin * 0.2 + pinH / 2), 2)
      const cy = -(it.pin - (hang - ALLOW) * s + it.size / 2)
      n.card.scale.set(it.size, it.size, 1)
      n.card.position.set(0, cy, 0)
      n.shadow.scale.set(it.size * 1.04, it.size * 1.04, 1)
      n.shadow.position.set(it.size * 0.02, cy - it.size * 0.04, -14)
      if (!n.placed) {
        n.placed = true
        n.dropAt = now + it.order * 120
      }
      n.pivot.visible = true
    }
  }

  const setPhoto = (i: number, src: string): void => {
    const n = nodes[i]
    const m = memories[i]
    if (!n || !m || !src) return
    void loadImage(src)
      .then((img) => {
        drawFront(n.front, m, paper, g, img)
        n.frontTex.needsUpdate = true
      })
      .catch(() => undefined)
  }

  const spin = (i: number, velocity: number): void => {
    const n = nodes[i]
    if (n) n.vel = Math.max(-14, Math.min(14, n.vel + velocity))
  }

  const backOut = (t: number): number => {
    const c1 = 1.70158
    const c3 = c1 + 1
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2
  }

  let last = performance.now()
  renderer.setAnimationLoop((t: number) => {
    const dt = Math.min(0.05, (t - last) / 1000)
    last = t
    const s = t / 1000
    for (const it of items) {
      const n = nodes[it.i]
      const m = memories[it.i]
      if (!n || !m) continue
      // падіння згори з перескоком
      const k = Math.min(1, Math.max(0, (t - n.dropAt) / 700))
      n.sway.position.y = (1 - backOut(k)) * (H * 0.6)
      n.sway.visible = t >= n.dropAt
      // гойдання навколо точки на нитці (±3.5°)
      const ph = ((s - m.sway.delay) / m.sway.dur) * Math.PI * 2
      n.sway.rotation.z = THREE.MathUtils.degToRad(3.5) * Math.sin(ph)
      // обертання картки: повільне «дихання» + інерція від пальця
      n.vel *= Math.pow(0.12, dt)
      n.rotY += n.vel * dt
      if (Math.abs(n.vel) < 0.4) {
        // доводимо до найближчого «лицем» положення й легко похитуємо
        const target = Math.round(n.rotY / (Math.PI * 2)) * Math.PI * 2 + Math.sin(s * 0.55 + n.phase) * 0.38
        n.rotY += (target - n.rotY) * Math.min(1, dt * 2.2)
      }
      n.card.rotation.y = n.rotY
      n.shadow.scale.x = it.size * 1.04 * Math.max(0.08, Math.abs(Math.cos(n.rotY)))
    }
    renderer.render(scene, camera)
  })

  const onLost = (e: Event): void => {
    e.preventDefault()
    onContextLost?.()
  }
  canvas.addEventListener('webglcontextlost', onLost)

  return {
    setLayout,
    setPhoto,
    spin,
    destroy() {
      canvas.removeEventListener('webglcontextlost', onLost)
      destroyRenderer(renderer)
      disposeTree(scene)
    },
  }
}

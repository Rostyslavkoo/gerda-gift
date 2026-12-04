// Паперові наліпки з фото Герди: photos-src/gerda/* → public/stickers/01.webp…
// Людей вирізає macOS Vision (scripts/cutout.swift, локально), далі кремовий «припуск» навколо силуету.
// Запуск: npm run stickers (потрібен macOS 14+ і Xcode Command Line Tools)
import { readdir, mkdir, rm, stat } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import sharp from 'sharp'

const SRC = 'photos-src/gerda'
const OUT = 'public/stickers'
const MAX = 560 // довша сторона наліпки, px
const BORDER = 14 // кремовий бортик, px
const PAPER = { r: 248, g: 241, b: 228 }
// фото, де в кадр потрапило зайве (нога, рука): беремо лише фігуру з найвищою головою
const ONLY_TOP = new Set(['IMG_7243.JPG'])

const bin = join(tmpdir(), 'gerda-cutout')
const fresh = await stat(bin).then((b) => stat('scripts/cutout.swift').then((s) => b.mtimeMs > s.mtimeMs)).catch(() => false)
if (!fresh) execFileSync('swiftc', ['-O', 'scripts/cutout.swift', '-o', bin], { stdio: 'inherit' })

const files = (await readdir(SRC)).filter((f) => /\.(jpe?g|png|heic|heif)$/i.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
await rm(OUT, { recursive: true, force: true })
await mkdir(OUT, { recursive: true })
let n = 0
for (const f of files) {
  const tmp = join(tmpdir(), `gerda-cut-${n}.png`)
  try {
    execFileSync(bin, [join(SRC, f), tmp, ...(ONLY_TOP.has(f) ? ['--top'] : [])], { stdio: 'pipe' })
  } catch {
    console.warn(`${f}: людину не знайдено, пропускаю`)
    continue
  }
  n++
  const cut = await sharp(tmp).resize(MAX - BORDER * 2, MAX - BORDER * 2, { fit: 'inside' }).png().toBuffer()
  const padded = await sharp(cut).extend({ top: BORDER, bottom: BORDER, left: BORDER, right: BORDER, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
  const { width: w, height: h } = await sharp(padded).metadata()
  // розширена маска: розмита альфа з порогом → бортик із м'яко закругленими «різами»
  const mask = await sharp(padded).extractChannel('alpha').blur(BORDER * 0.55).threshold(12).toBuffer()
  const paper = await sharp({ create: { width: w, height: h, channels: 3, background: PAPER } }).joinChannel(mask).png().toBuffer()
  const out = join(OUT, `${String(n).padStart(2, '0')}.webp`)
  const info = await sharp(paper).composite([{ input: padded }]).webp({ quality: 82, alphaQuality: 90 }).toFile(out)
  console.log(`${f} → ${out}  ${info.width}×${info.height}  ${Math.round(info.size / 1024)} KB`)
  await rm(tmp, { force: true })
}

// Фото для сайту: photos-src/* → public/photos/01.webp, 02.webp… у порядку імен файлів.
// Довша сторона до 1400px, WebP q80 (нижче, якщо файл > 300 KB), поворот за EXIF.
// Чорні смуги по краях (скриншоти) обрізаються. Метадані (EXIF, GPS) не зберігаються: sharp прибирає їх за замовчуванням.
// Запуск: npm run photos
import { readdir, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

const SRC = 'photos-src'
const OUT = 'public/photos'
const MAX = 1400
const LIMIT = 300 * 1024

const files = (await readdir(SRC).catch(() => []))
  .filter((f) => !f.startsWith('.'))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

const heic = files.filter((f) => /\.(heic|heif)$/i.test(f))
if (heic.length) {
  console.warn(`HEIC sharp не читає, спершу сконвертуй у JPG (${heic.join(', ')}):`)
  console.warn(`  sips -s format jpeg "${SRC}/файл.heic" --out "${SRC}/файл.jpg"`)
}

const photos = files.filter((f) => /\.(jpe?g|png|webp)$/i.test(f))
if (!photos.length) {
  console.log(`у ${SRC}/ немає фото`)
  process.exit(0)
}
await mkdir(OUT, { recursive: true })

for (const [i, f] of photos.entries()) {
  const src = join(SRC, f)
  const out = join(OUT, `${String(i + 1).padStart(2, '0')}.webp`)
  // дата зйомки з EXIF (якщо є) — підказка для content.ts; у результат не потрапляє
  const meta = await sharp(src).metadata()
  const d = meta.exif?.toString('latin1').match(/(\d{4}):(\d{2}):(\d{2}) \d{2}:\d{2}:\d{2}/)
  let q = 80
  let info
  for (;;) {
    info = await sharp(src)
      .rotate()
      .trim({ background: '#000000', threshold: 12 }) // чорні смуги скриншотів
      .resize(MAX, MAX, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: q })
      .toFile(out)
    if (info.size <= LIMIT || q <= 60) break
    q -= 5
  }
  const kb = Math.round(info.size / 1024)
  console.log(`${f} → ${out}  ${info.width}×${info.height}  ${kb} KB${q < 80 ? `  q${q}` : ''}${d ? `  знято ${d[1]}-${d[2]}-${d[3]}` : ''}`)
}

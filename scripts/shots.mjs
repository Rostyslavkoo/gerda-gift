// Скриншоти для перевірки етапу.
// node scripts/shots.mjs <папка> [сцена[?query]...]
// Приклад: node scripts/shots.mjs stage1 night letter "cut&m=2"
// Потрібен свіжий `npm run build`. Перевіряє скрол, помилки консолі й шрифти.
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

const [dir = 'misc', ...scenesArg] = process.argv.slice(2)
const scenes = scenesArg.length ? scenesArg : ['teaser', 'night', 'letter', 'cut', 'garland', 'coupon', 'finale']
const sizes = [
  { w: 390, h: 844, dpr: 2, mobile: true },
  { w: 1440, h: 900, dpr: 1, mobile: false },
  { w: 360, h: 640, dpr: 2, mobile: true },
]
const outDir = `screenshots/${dir}`
await mkdir(outDir, { recursive: true })

const server = await preview({ preview: { port: 4173, strictPort: false }, logLevel: 'error' })
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch()
const problems = []

for (const s of sizes) {
  const ctx = await browser.newContext({
    viewport: { width: s.w, height: s.h },
    deviceScaleFactor: s.dpr,
    isMobile: s.mobile,
    hasTouch: s.mobile,
  })
  for (const sc of scenes) {
    const page = await ctx.newPage()
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(`[${sc} ${s.w}] console.${m.type()}: ${m.text()}`)
    })
    page.on('pageerror', (e) => problems.push(`[${sc} ${s.w}] pageerror: ${e.message}`))
    await page.goto(`${base}?scene=${sc}&force=1`)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(Number(process.env.WAIT ?? 1200))
    const info = await page.evaluate(() => {
      const se = document.scrollingElement
      return {
        scrollX: se.scrollWidth > window.innerWidth,
        scrollY: se.scrollHeight > window.innerHeight,
        fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight}`),
      }
    })
    if (info.scrollX || info.scrollY) problems.push(`[${sc} ${s.w}x${s.h}] page scroll x=${info.scrollX} y=${info.scrollY}`)
    if (sc === scenes[0] && s === sizes[0]) console.log('loaded fonts:', [...new Set(info.fonts)].join(', '))
    const name = sc.replace(/[^a-z0-9=]+/gi, '_')
    await page.screenshot({ path: `${outDir}/${name}-${s.w}x${s.h}.png` })
    await page.close()
  }
  await ctx.close()
}

await browser.close()
await new Promise((r) => server.httpServer.close(r))
console.log(problems.length ? problems.join('\n') : 'no problems')
console.log(`saved to ${outDir}/`)

// Перевірка взаємодій сцен у Playwright (потрібен свіжий build).
// node scripts/check.mjs <сценарій>   — сценарії нижче, скриншоти в screenshots/<stage>/
// кількість спогадів — з content.ts
const MEM = (readFileSync('src/content.ts', 'utf8').match(/\{ shape: '/g) ?? []).length
import { readFileSync } from 'node:fs'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }

const log = []
const ok = (cond, msg) => log.push(`${cond ? 'OK  ' : 'FAIL'} ${msg}`)

async function centerOf(page, selector) {
  const b = await page.locator(selector).first().boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
const sceneText = (page) => page.locator('section.scene').last().innerText()

/** Точки контуру `.cutter-guide` в екранних координатах. */
async function contourPoints(page, n = 90) {
  return page.evaluate((n) => {
    const path = document.querySelector('.cutter-guide')
    const m = path.getScreenCTM()
    // аркуш у CSS-перспективі: getScreenCTM її не враховує — рахуємо через 4 кути (гомографія)
    const cs = [...document.querySelectorAll('.cut-stage .corner')].map((e) => {
      const r = e.getBoundingClientRect()
      return { x: r.left, y: r.top }
    })
    let project = (p) => new DOMPoint(p.x, p.y).matrixTransform(m)
    if (cs.length === 4) {
      const [p0, p1, p2, p3] = cs
      const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x
      const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y
      const det = dx1 * dy2 - dx2 * dy1 || 1e-9
      const g = (dx3 * dy2 - dx2 * dy3) / det
      const h = (dx1 * dy3 - dx3 * dy1) / det
      const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + h * p3.x
      const d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + h * p3.y
      project = (p) => {
        const u = p.x / 300, v = p.y / 300
        const w = g * u + h * v + 1
        return { x: (a * u + b * v + p0.x) / w, y: (d * u + e * v + p0.y) / w }
      }
    }
    const L = path.getTotalLength()
    const out = []
    for (let i = 0; i <= n; i++) {
      const p = path.getPointAtLength((L * i) / n)
      const s = project(p)
      // невеликий «тремор» руки: ±4px
      out.push({ x: s.x + Math.sin(i * 1.7) * 4, y: s.y + Math.cos(i * 1.3) * 4 })
    }
    return out
  }, n)
}
const pageMoved = (page) =>
  page.evaluate(() => window.scrollX + window.scrollY + (document.scrollingElement?.scrollTop ?? 0) + (window.visualViewport?.offsetTop ?? 0))

async function traceWithFinger(page, pts, stepMs, onHalf) {
  const cdp = await page.context().newCDPSession(page)
  const tp = (p) => [{ x: p.x, y: p.y, id: 1, radiusX: 8, radiusY: 8, force: 1 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(pts[0]) })
  for (let i = 1; i < pts.length; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(pts[i]) })
    await page.waitForTimeout(stepMs)
    if (i === Math.floor(pts.length / 2) && onHalf) await onHalf()
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
async function traceWithMouse(page, pts, stepMs, onHalf) {
  await page.mouse.move(pts[0].x, pts[0].y)
  await page.mouse.down()
  for (let i = 1; i < pts.length; i++) {
    await page.mouse.move(pts[i].x, pts[i].y)
    await page.waitForTimeout(stepMs)
    if (i === Math.floor(pts.length / 2) && onHalf) await onHalf()
  }
  await page.mouse.up()
}

// лічильник AudioContext / осциляторів — щоб перевірити звук без навушників
const AUDIO_PROBE = () => {
  const AC = window.AudioContext
  window.__audio = { contexts: 0, osc: 0, ctx: null }
  const origOsc = AC.prototype.createOscillator
  AC.prototype.createOscillator = function () {
    window.__audio.osc++
    window.__audio.ctx = this
    return origOsc.call(this)
  }
  const origResume = AC.prototype.resume
  AC.prototype.resume = function () {
    window.__audio.ctx = this
    return origResume.call(this)
  }
  window.AudioContext = new Proxy(AC, {
    construct(target, args) {
      window.__audio.contexts++
      const c = new target(...args)
      window.__audio.ctx = c
      return c
    },
  })
}

const scenarios = {
  async three(browser, base) {
    const dir = 'screenshots/3d'
    await mkdir(dir, { recursive: true })
    for (const [name, opts] of [['390x844', MOBILE], ['1440x900', DESKTOP]]) {
      const ctx = await browser.newContext({ ...opts, acceptDownloads: true })
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(`${base}?scene=night`)
      await page.waitForTimeout(3500)
      if (opts === MOBILE) {
        // телефон: декоративне 3D вимкнене заради плавності — легке вікно з шарами й 2D-сніг
        ok((await page.locator('.window-box.flat').count()) === 1, `${name}: легке вікно (растр + шари)`)
        ok((await page.locator('.overlay3d.on').count()) === 0 && (await page.locator('.snow').count()) === 1, `${name}: 2D-сніг на телефоні`)
      } else {
        ok((await page.locator('.window-box.is3d').count()) === 1, `${name}: вікно-діорама в 3D`)
        ok((await page.locator('.overlay3d.on').count()) === 1 && (await page.locator('.snow').count()) === 0, `${name}: 3D-сніг замість 2D`)
      }
      await page.screenshot({ path: `${dir}/night-${name}.png` })
      await page.goto(`${base}?scene=garland`)
      await page.waitForTimeout(3000)
      ok((await page.locator('.area.is3d').count()) === 1, `${name}: гірлянда в 3D`)
      await page.locator('.figure').nth(1).click({ force: true })
      await page.waitForTimeout(500)
      ok((await page.locator('.lightbox').count()) === 1, `${name}: тап по 3D-фігурці відкриває лайтбокс`)
      await page.keyboard.press('Escape')
      await page.screenshot({ path: `${dir}/garland-${name}.png` })
      await page.goto(`${base}?scene=cut&m=1`)
      await page.waitForTimeout(2500)
      ok((await page.locator('.cut-stage.is3d').count()) === 1, `${name}: різання — 3D-шматок готовий`)
      await page.locator('.stage-box').focus()
      await page.keyboard.press('Enter')
      await page.waitForTimeout(2300)
      ok(await page.locator('.cut-stage .gl').isVisible(), `${name}: після вирізання шматок у 3D`)
      await page.screenshot({ path: `${dir}/cut-flipped-${name}.png` })
      await page.waitForTimeout(1200)
      await page.locator('.btn-next').click()
      await page.waitForTimeout(1500)
      ok((await page.locator('.sheet-wrap').count()) === 1 && (await page.locator('.cut-stage.is3d').count()) === 1, `${name}: новий аркуш після 3D-перегортання, старий канвас звільнено`)
      await page.goto(`${base}?scene=finale`)
      await page.waitForTimeout(1500)
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.locator('.f-save').click()])
      await dl.saveAs(`${dir}/coupon-${name}.png`)
      ok(dl.suggestedFilename().endsWith('.png'), `${name}: купон зберігається картинкою (${dl.suggestedFilename()})`)
      await page.screenshot({ path: `${dir}/finale-${name}.png` })
      ok(errors.length === 0, `${name}: без помилок ${errors.join('; ')}`)
      await ctx.close()
    }
    // без WebGL / ?flat=1 — усе лишається 2D
    const ctx = await browser.newContext(MOBILE)
    const page = await ctx.newPage()
    await page.goto(`${base}?scene=night&flat=1`)
    await page.waitForTimeout(1500)
    ok((await page.locator('.window-box.is3d').count()) === 0 && (await page.locator('.snow').count()) === 1, 'фолбек: ?flat=1 → 2D-вікно й 2D-сніг')
    await ctx.close()
  },

  async atmosphere(browser, base) {
    const dir = 'screenshots/stage7'
    await mkdir(dir, { recursive: true })

    // звук: лише після жесту; кнопка вимикає; вибір запам'ятовується
    {
      const ctx = await browser.newContext(MOBILE)
      await ctx.addInitScript(AUDIO_PROBE)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(`${base}?scene=night`)
      await page.waitForTimeout(1200)
      let a = await page.evaluate(() => ({ c: window.__audio.contexts, o: window.__audio.osc }))
      ok(a.c === 0, `до жесту AudioContext не створюється (${a.c})`)
      const p = await centerOf(page, '.pillow-hit')
      await page.touchscreen.tap(p.x, p.y)
      await page.waitForTimeout(1500)
      a = await page.evaluate(() => ({ c: window.__audio.contexts, o: window.__audio.osc, s: window.__audio.ctx?.state }))
      ok(a.c === 1 && a.o > 6, `після тапу грає скринька (ctx ${a.s}, осциляторів ${a.o})`)
      await page.locator('.sound-toggle').click()
      await page.waitForTimeout(300)
      const o1 = await page.evaluate(() => window.__audio.osc)
      await page.waitForTimeout(1500)
      const o2 = await page.evaluate(() => window.__audio.osc)
      ok(o1 === o2, `кнопка вимикає музику (осц. ${o1}→${o2})`)
      const saved = await page.evaluate(() => localStorage.getItem('gerda.sound'))
      ok(saved === 'off', `вибір збережено (${saved})`)
      await page.reload()
      await page.waitForTimeout(900)
      const pressed = await page.locator('.sound-toggle').getAttribute('aria-pressed')
      ok(pressed === 'false', `після перезавантаження звук вимкнено (aria-pressed=${pressed})`)
      const p2 = await centerOf(page, '.pillow-hit')
      await page.touchscreen.tap(p2.x, p2.y)
      await page.waitForTimeout(1200)
      const o3 = await page.evaluate(() => window.__audio.osc)
      ok(o3 === 0, `з вимкненим звуком тап нічого не грає (${o3})`)
      await page.screenshot({ path: `${dir}/night-sound-off-390x844.png` })
      ok(errors.length === 0, `звук без помилок ${errors.join('; ')}`)
      await ctx.close()
    }

    // Миколай на дахах: перемотуємо анімацію на середину проходу
    for (const [name, opts] of [['390x844', MOBILE], ['1440x900', DESKTOP]]) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=night`)
      await page.waitForTimeout(1000)
      await page.evaluate(() => {
        for (const an of document.getAnimations()) if (an.animationName?.startsWith('mykolai-walk')) an.currentTime = 22000
      })
      await page.waitForTimeout(100)
      const box = await page.locator('.window-wrap').boundingBox()
      await page.screenshot({ path: `${dir}/mykolai-${name}.png`, clip: { x: box.x, y: box.y + box.height * 0.55, width: box.width, height: box.height * 0.45 } })
      await page.screenshot({ path: `${dir}/night-${name}.png` })
      await ctx.close()
    }

    // prefers-reduced-motion
    {
      const ctx = await browser.newContext({ ...MOBILE, reducedMotion: 'reduce' })
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=night`)
      await page.waitForTimeout(1000)
      const r = await page.evaluate(() => ({
        flakes: document.querySelectorAll('.flake').length,
        flakeAnim: getComputedStyle(document.querySelector('.flake')).animationName,
        flagAnim: getComputedStyle(document.querySelector('.flag')).animationName,
        santa: getComputedStyle(document.querySelector('.mykolai-walk')).display,
        sceneT: getComputedStyle(document.documentElement).getPropertyValue('--t-scene').trim(),
      }))
      ok(r.flakes === 6 && r.flakeAnim === 'none', `reduced-motion: 6 статичних сніжинок (${r.flakes}, ${r.flakeAnim})`)
      ok(r.flagAnim === 'none', 'reduced-motion: прапорці не гойдаються')
      ok(r.santa === 'none', 'reduced-motion: Миколай не ходить')
      ok(['200ms', '.2s', '0.2s'].includes(r.sceneT), `reduced-motion: переходи ${r.sceneT}`)
      await page.screenshot({ path: `${dir}/reduced-night-390x844.png` })
      await page.goto(`${base}?scene=cut&m=0`)
      await page.waitForTimeout(800)
      await page.locator('.stage-box').focus()
      await page.keyboard.press('Enter')
      await page.waitForTimeout(2600)
      const backTf = await page.locator('.face.back').evaluate((el) => [getComputedStyle(el).transform, getComputedStyle(el).opacity])
      ok(backTf[0] === 'none' && backTf[1] === '1', `reduced-motion: переворот → crossfade (${backTf.join(', ')})`)
      await ctx.close()
    }

    // тизер (debug: відлік 10 с) → «Ніч»
    for (const [name, opts] of [['390x844', MOBILE], ['1440x900', DESKTOP]]) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=teaser&debug=1`)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(1300)
      const t1 = await page.locator('.countdown').innerText()
      await page.screenshot({ path: `${dir}/teaser-${name}.png` })
      if (name === '390x844') {
        await page.waitForTimeout(2000)
        const t2 = await page.locator('.countdown').innerText()
        ok(t1 !== t2, `тизер: відлік іде (${t1.replace(/\n/g, '')} → ${t2.replace(/\n/g, '')})`)
        await page.waitForTimeout(8500)
        ok((await page.locator('.bed').count()) > 0, 'тизер: коли час настає — «Ніч»')
      }
      await ctx.close()
    }
  },

  async coupon(browser, base) {
    const dir = 'screenshots/stage6'
    await mkdir(dir, { recursive: true })
    const sizes = [
      ['390x844', MOBILE, traceWithFinger],
      ['1440x900', DESKTOP, traceWithMouse],
      ['360x640', { ...MOBILE, viewport: { width: 360, height: 640 } }, traceWithFinger],
    ]
    for (const [name, opts, trace] of sizes) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto(`${base}?scene=coupon`)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(1000)
      await page.screenshot({ path: `${dir}/coupon-${name}.png` })
      const pts = await contourPoints(page, 30)
      const t0 = Date.now()
      await trace(page, pts, 30)
      await page.waitForSelector('.phase-cut, .phase-finale', { timeout: 3000 }).catch(() => null)
      ok(await page.locator('.phase-cut, .phase-finale').count(), `[${name}] купон відрізано за ${((Date.now() - t0) / 1000).toFixed(1)} с`)
      ok(await pageMoved(page) === 0, `[${name}] сторінка не рухалась`)
      await page.waitForTimeout(450)
      await page.screenshot({ path: `${dir}/coupon-confetti-${name}.png` })
      await page.waitForTimeout(1800)
      await page.screenshot({ path: `${dir}/finale-${name}.png` })
      ok(await page.locator('.phase-finale').count(), `[${name}] фінал показано`)
      // фінал і кнопка в межах екрана
      const b = await page.locator('.f-again').boundingBox()
      ok(b && b.y + b.height <= opts.viewport.height, `[${name}] «ще раз» на екрані (низ ${Math.round(b.y + b.height)})`)
      const confettiLeft = await page.locator('.confetti-piece').count()
      await page.waitForTimeout(1500)
      ok((await page.locator('.confetti-piece').count()) === 0, `[${name}] конфеті прибирається (${confettiLeft}→0)`)
      await page.locator('.f-again').click()
      await page.waitForTimeout(1200)
      ok((await page.locator('.bed').count()) > 0, `[${name}] «ще раз» повертає на «Ніч»`)
      ok(!(await page.locator('.bed.lifted').count()), `[${name}] подушка знову опущена`)
      ok(errors.length === 0, `[${name}] без помилок ${errors.join('; ')}`)
      await ctx.close()
    }
    // «ріж за мене» на купоні
    {
      const ctx = await browser.newContext(MOBILE)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=coupon`)
      await page.waitForTimeout(5400)
      await page.locator('.btn-auto').click()
      await page.waitForSelector('.phase-finale', { timeout: 5000 }).catch(() => null)
      ok(await page.locator('.phase-finale').count(), '«ріж за мене» на купоні працює')
      await ctx.close()
    }
    // прямий вхід ?scene=finale
    {
      const ctx = await browser.newContext(MOBILE)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=finale`)
      await page.waitForTimeout(1000)
      ok(await page.locator('.phase-finale').count(), '?scene=finale відкриває фінал')
      await ctx.close()
    }
  },

  async garland(browser, base) {
    const dir = 'screenshots/stage5'
    await mkdir(dir, { recursive: true })
    const sizes = [
      ['390x844', MOBILE],
      ['1440x900', DESKTOP],
      ['360x640', { ...MOBILE, viewport: { width: 360, height: 640 } }],
      ['768x1024', { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 1, hasTouch: true }],
    ]
    for (const [name, opts] of sizes) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto(`${base}?scene=garland`)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(450)
      await page.screenshot({ path: `${dir}/garland-drop-${name}.png` })
      await page.waitForTimeout(1500)
      await page.screenshot({ path: `${dir}/garland-${name}.png` })
      const figs = await page.locator('.figure').count()
      ok(figs === MEM, `[${name}] на гірлянді ${figs} фігурок`)
      // фігурки не виходять за екран і не перекривають кнопку
      const vw = opts.viewport.width
      const btn = await page.locator('.actions button').boundingBox()
      const boxes = await page.locator('.figure').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))
      const out = boxes.filter((b) => b.left < -2 || b.right > vw + 2 || b.bottom > btn.y + 4)
      ok(out.length === 0, `[${name}] фігурки в межах екрана й над кнопкою`)
      // тап → лайтбокс
      const f = await centerOf(page, '.figure >> nth=1')
      if (opts.hasTouch) await page.touchscreen.tap(f.x, f.y)
      else await page.mouse.click(f.x, f.y)
      await page.waitForTimeout(700)
      ok(await page.locator('.lightbox').count(), `[${name}] тап відкриває лайтбокс`)
      const focused = await page.evaluate(() => document.activeElement?.className)
      ok(focused === 'close', `[${name}] фокус на кнопці закриття`)
      await page.screenshot({ path: `${dir}/lightbox-${name}.png` })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(500)
      ok(!(await page.locator('.lightbox').count()), `[${name}] Esc закриває`)
      // тап будь-де закриває
      await page.locator('.figure').first().click({ force: true })
      await page.waitForTimeout(600)
      await page.mouse.click(10, opts.viewport.height - 10)
      await page.waitForTimeout(500)
      ok(!(await page.locator('.lightbox').count()), `[${name}] тап поза фото закриває`)
      await page.locator('.figure').first().click({ force: true })
      await page.waitForTimeout(600)
      await page.locator('.lightbox .close').click()
      await page.waitForTimeout(500)
      ok(!(await page.locator('.lightbox').count()), `[${name}] × закриває`)
      await page.locator('.actions button').click()
      await page.waitForTimeout(1000)
      ok((await sceneText(page)).includes('КУПОН'), `[${name}] кнопка веде на купон`)
      ok(errors.length === 0, `[${name}] без помилок ${errors.join('; ')}`)
      await ctx.close()
    }
  },

  async cut(browser, base) {
    const dir = 'screenshots/stage4'
    await mkdir(dir, { recursive: true })
    const sizes = [
      ['390x844', MOBILE, traceWithFinger],
      ['1440x900', DESKTOP, traceWithMouse],
      ['360x640', { ...MOBILE, viewport: { width: 360, height: 640 } }, traceWithFinger],
    ]
    for (const [name, opts, trace] of sizes) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto(`${base}?scene=cut&m=0`)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(1000)
      await page.screenshot({ path: `${dir}/cut-start-${name}.png` })
      const pts = await contourPoints(page)
      const t0 = Date.now()
      let moved = 0
      await trace(page, pts, 28, async () => {
        moved += await pageMoved(page)
        await page.screenshot({ path: `${dir}/cut-half-${name}.png` })
      })
      await page.waitForSelector('.cut-stage.is-flipped', { timeout: 3000 }).catch(() => null)
      const dt = ((Date.now() - t0) / 1000).toFixed(1)
      ok(await page.locator('.cut-stage.is-flipped').count(), `[${name}] вирізано ${trace === traceWithFinger ? 'пальцем' : 'мишкою'} за ${dt} с`)
      moved += await pageMoved(page)
      ok(moved === 0, `[${name}] сторінка під час різання не рухалась`)
      await page.waitForTimeout(500)
      await page.screenshot({ path: `${dir}/cut-flip-mid-${name}.png` })
      await page.waitForTimeout(1200)
      ok(await page.locator('.caption').count(), `[${name}] з'явився підпис`)
      await page.screenshot({ path: `${dir}/cut-revealed-${name}.png` })
      await page.locator('.btn-next').click()
      await page.waitForTimeout(650)
      await page.screenshot({ path: `${dir}/cut-next-transition-${name}.png` })
      await page.waitForTimeout(800)
      const hasHint = await page.locator('.hint').count()
      ok(hasHint, `[${name}] «далі» відкриває наступний спогад`)
      await page.screenshot({ path: `${dir}/cut-second-${name}.png` })
      ok(errors.length === 0, `[${name}] без помилок ${errors.join('; ')}`)
      await ctx.close()
    }

    // усі 6 фігур мишкою (debug=1 показує точки)
    for (const shape of ['heart', 'star', 'circle', 'house', 'mitten', 'tree']) {
      const ctx = await browser.newContext(DESKTOP)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=cut&m=1&debug=1&shape=${shape}`)
      await page.waitForTimeout(900)
      const pts = await contourPoints(page, 80)
      const t0 = Date.now()
      await traceWithMouse(page, pts, 30, shape === 'tree' ? () => page.screenshot({ path: `${dir}/debug-tree-half.png` }) : null)
      await page.waitForSelector('.cut-stage.is-flipped', { timeout: 3000 }).catch(() => null)
      const okCut = await page.locator('.cut-stage.is-flipped').count()
      ok(okCut, `фігура ${shape}: вирізано мишкою за ${((Date.now() - t0) / 1000).toFixed(1)} с`)
      if (shape === 'tree' || shape === 'mitten') {
        await page.waitForTimeout(1400)
        await page.screenshot({ path: `${dir}/shape-${shape}-revealed.png` })
      }
      await ctx.close()
    }

    // «ріж за мене»: з'являється через 5 с і дорізає
    {
      const ctx = await browser.newContext(MOBILE)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=cut&m=2`)
      await page.waitForTimeout(1500)
      ok(!(await page.locator('.btn-auto.visible').count()), '«ріж за мене» прихована перші 5 с')
      await page.waitForTimeout(4000)
      ok(await page.locator('.btn-auto.visible').count(), '«ріж за мене» з\'явилась через 5 с')
      await page.locator('.btn-auto').click()
      await page.waitForTimeout(900)
      await page.screenshot({ path: `${dir}/auto-mid-390x844.png` })
      await page.waitForSelector('.cut-stage.is-flipped', { timeout: 4000 }).catch(() => null)
      ok(await page.locator('.cut-stage.is-flipped').count(), '«ріж за мене» вирізає фігуру')
      await ctx.close()
    }

    // клавіатура: Tab на сцену → Enter = «ріж за мене»; останній спогад → «Гірлянда»
    {
      const ctx = await browser.newContext(DESKTOP)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=cut&m=${MEM - 1}`)
      await page.waitForTimeout(900)
      await page.keyboard.press('Tab')
      const focused = await page.evaluate(() => document.activeElement?.className ?? '')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.cut-stage.is-flipped', { timeout: 4000 }).catch(() => null)
      ok(await page.locator('.cut-stage.is-flipped').count(), `Tab (${focused}) + Enter вирізає`)
      await page.waitForTimeout(1500)
      const label = await page.locator('.btn-next').innerText()
      ok(label.includes('гірлянду'), `на останньому спогаді кнопка «${label}»`)
      await page.locator('.btn-next').click()
      await page.waitForTimeout(1400)
      ok((await sceneText(page)).includes('Гірлянда'), 'після останнього — «Гірлянда»')
      await ctx.close()
    }
  },

  async letter(browser, base) {
    const dir = 'screenshots/stage3'
    await mkdir(dir, { recursive: true })
    const sizes = [['390x844', MOBILE], ['1440x900', DESKTOP], ['360x640', { ...MOBILE, viewport: { width: 360, height: 640 } }]]
    for (const [name, opts] of sizes) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto(`${base}?scene=letter`)
      await page.evaluate(() => document.fonts.ready)
      if (name === '390x844') {
        // кадри таймлайну
        for (const t of [250, 450, 450, 600, 500]) {
          await page.waitForTimeout(t)
          await page.screenshot({ path: `${dir}/letter-t${Date.now() % 100000}-${name}.png` })
        }
      } else await page.waitForTimeout(2700)
      // тап по картці показує все
      const card = await centerOf(page, '.card')
      if (opts.hasTouch) await page.touchscreen.tap(card.x, card.y)
      else await page.mouse.click(card.x, card.y)
      await page.waitForTimeout(700)
      const onCount = await page.locator('.line.on').count()
      ok(onCount === 10, `[${name}] тап показує всі рядки (${onCount}/10)`)
      ok(await page.locator('.actions.on').count(), `[${name}] кнопка з'явилась`)
      const btn = await page.locator('.actions button').boundingBox()
      const vh = opts.viewport.height
      ok(btn && btn.y + btn.height <= vh, `[${name}] кнопка на екрані (низ ${Math.round(btn.y + btn.height)} ≤ ${vh})`)
      const scroll = await page.locator('.card-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
      log.push(`     [${name}] card-body scrollHeight/clientHeight = ${scroll.join('/')}`)
      await page.screenshot({ path: `${dir}/letter-full-${name}.png` })
      await page.locator('.actions button').click()
      await page.waitForTimeout(1000)
      ok((await sceneText(page)).includes('Виріж спогад'), `[${name}] кнопка веде у «Виріж спогад»`)
      ok(errors.length === 0, `[${name}] без помилок ${errors.join('; ')}`)
      await ctx.close()
    }
  },

  async night(browser, base) {
    const dir = 'screenshots/stage2'
    await mkdir(dir, { recursive: true })

    // 1) мобільний: тап по подушці → підняття → тап по конверту → «Лист»
    for (const [name, opts] of [['390x844', MOBILE], ['1440x900', DESKTOP], ['360x640', { ...MOBILE, viewport: { width: 360, height: 640 } }]]) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto(`${base}?scene=night`)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(900)
      const p = await centerOf(page, '.pillow-hit')
      if (opts.hasTouch) await page.touchscreen.tap(p.x, p.y)
      else await page.mouse.click(p.x, p.y)
      await page.waitForTimeout(1300)
      const tag = await page.locator('.tag-text').innerText()
      ok(tag.includes('конверт'), `[${name}] тап піднімає подушку, ярлик: «${tag.replace(/\n/g, ' / ')}»`)
      await page.screenshot({ path: `${dir}/night-lifted-${name}.png` })
      const e = await centerOf(page, '.env-body')
      if (opts.hasTouch) await page.touchscreen.tap(e.x, e.y)
      else await page.mouse.click(e.x, e.y)
      await page.waitForTimeout(300)
      await page.screenshot({ path: `${dir}/night-envelope-fly-${name}.png` })
      await page.waitForTimeout(1200)
      const t = await sceneText(page)
      ok(t.includes('Дорога Герд'), `[${name}] тап по конверту веде в «Лист»`)
      ok(errors.length === 0, `[${name}] без помилок у консолі ${errors.join('; ')}`)
      await ctx.close()
    }

    // 2) свайп угору мишкою (Pointer Events) > 50px
    {
      const ctx = await browser.newContext(DESKTOP)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=night`)
      await page.waitForTimeout(900)
      const p = await centerOf(page, '.pillow-hit')
      await page.mouse.move(p.x, p.y)
      await page.mouse.down()
      for (let i = 1; i <= 8; i++) await page.mouse.move(p.x, p.y - i * 5)
      await page.waitForTimeout(100)
      const mid = await page.locator('.pillow').evaluate((el) => getComputedStyle(el).transform)
      ok(mid !== 'none', `свайп: подушка тягнеться за пальцем (${mid})`)
      await page.mouse.up() // 40px — замало
      await page.waitForTimeout(900)
      ok(!(await page.locator('.bed.lifted').count()), 'свайп 40px не піднімає')
      await page.mouse.move(p.x, p.y)
      await page.mouse.down()
      for (let i = 1; i <= 10; i++) await page.mouse.move(p.x, p.y - i * 8)
      await page.mouse.up()
      await page.waitForTimeout(900)
      ok(await page.locator('.bed.lifted').count(), 'свайп 80px піднімає подушку')
      await ctx.close()
    }

    // 3) клавіатура: Tab → Enter піднімає
    {
      const ctx = await browser.newContext(DESKTOP)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=night`)
      await page.waitForTimeout(900)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(900)
      ok(await page.locator('.bed.lifted').count(), 'Tab + Enter піднімає подушку')
      await ctx.close()
    }
  },
}

const which = process.argv[2]
if (!scenarios[which]) {
  console.log(`сценарії: ${Object.keys(scenarios).join(', ')}`)
  process.exit(1)
}
const server = await preview({ preview: { port: 4175 }, logLevel: 'error' })
const browser = await chromium.launch()
try {
  await scenarios[which](browser, server.resolvedUrls.local[0])
} finally {
  await browser.close()
  await new Promise((r) => server.httpServer.close(r))
}
console.log(log.join('\n'))
if (log.some((l) => l.startsWith('FAIL'))) process.exit(1)

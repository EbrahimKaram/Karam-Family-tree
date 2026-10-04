/**
 * Ambient backdrop — warm dark air, light shafts, incense, golden dust,
 * and a faint breathing Maronite cross. Rendered on a background canvas
 * behind the tree.
 *
 * Moved verbatim out of FamilyTreeD3.vue (behavior unchanged). Factory
 * keeps per-instance state so mounts are independent and cleanup is
 * explicit. Also pauses when the tab is hidden to save battery.
 *
 * Usage:
 *   const backdrop = createBackdrop()
 *   backdrop.mount(canvasEl, containerEl)  // sizes + starts the loop
 *   backdrop.resize()                     // on window resize
 *   backdrop.destroy()                    // on unmount
 */
const DUST_HUES = [[255, 212, 145], [255, 182, 105], [245, 205, 165]]
const CROSS_BARS = [[0.18, 0.24], [0.31, 0.38], [0.44, 0.52]] // [yFrac, halfLenFrac]

function newDust(w, h, anyY) {
  return {
    x: Math.random() * w,
    y: anyY ? Math.random() * h : h * 0.25 + Math.random() * h * 0.75,
    vy: 0.05 + Math.random() * 0.28,
    drift: (Math.random() - 0.5) * 0.3,
    swayFreq: 0.0004 + Math.random() * 0.001,
    phase: Math.random() * Math.PI * 2,
    s: 0.6 + Math.random() * 2.0,
    life: 0,
    max: 620 + Math.random() * 820,
    flick: 0.003 + Math.random() * 0.01,
    hue: DUST_HUES[(Math.random() * DUST_HUES.length) | 0],
    big: Math.random() < 0.12
  }
}

export function createBackdrop() {
  let smokeRAF = 0
  let shafts = []
  let puffs = []
  let incense = []
  let dust = []
  let bgW = 0
  let bgH = 0
  let canvas = null
  let onVisibility = null

  function seedBackdrop(w, h) {
    shafts = []
    const ns = Math.max(3, Math.round(w / 420))
    for (let i = 0; i < ns; i++) {
      shafts.push({
        x: (w * (i + 0.7)) / (ns + 0.4) + (Math.random() - 0.5) * 60,
        w: 70 + Math.random() * 70,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.03 + Math.random() * 0.028
      })
    }
    puffs = []
    const np = Math.min(12, Math.max(8, Math.round(w / 160)))
    for (let i = 0; i < np; i++) {
      puffs.push({
        bx: Math.random() * w,
        y: Math.random() * h,
        r: 110 + Math.random() * 160,
        speed: 0.05 + Math.random() * 0.1,
        swayAmp: 20 + Math.random() * 36,
        swayFreq: 0.00006 + Math.random() * 0.00012,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.018 + Math.random() * 0.028
      })
    }
    incense = []
    const ni = Math.min(28, Math.max(12, Math.round((w * h) / 20000)))
    for (let i = 0; i < ni; i++) {
      incense.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 18 + Math.random() * 34,
        phase: Math.random() * Math.PI * 2,
        flick: 0.0004 + Math.random() * 0.0009,
        drift: (Math.random() - 0.5) * 0.14,
        vy: -(0.03 + Math.random() * 0.1),
        alpha: 0.035 + Math.random() * 0.05
      })
    }
    dust = []
    const nd = Math.min(150, Math.max(60, Math.round((w * h) / 12000)))
    for (let i = 0; i < nd; i++) dust.push(newDust(w, h, true))
  }

  function seg(g, x1, y1, x2, y2) {
    g.beginPath()
    g.moveTo(x1, y1)
    g.lineTo(x2, y2)
    g.stroke()
  }

  function crossLines(g, cx, top, bot, R) {
    seg(g, cx, top, cx, bot)
    for (const [yf, hf] of CROSS_BARS) {
      const y = top + (bot - top) * yf
      const hl = R * hf
      seg(g, cx - hl, y, cx + hl, y)
    }
  }

  function trefoil(g, x, y, ang, br) {
    for (const off of [0, 0.62, -0.62]) {
      const a = ang + off
      g.beginPath()
      g.arc(x + Math.cos(a) * br * 0.85, y + Math.sin(a) * br * 0.85, br, 0, Math.PI * 2)
      g.fill()
    }
  }

  function paintMaroniteCross(g, t) {
    const cx = bgW / 2
    const cy = bgH * 0.40
    const R = Math.min(bgW, bgH) * 0.30
    const pulse = 0.72 + 0.28 * Math.sin(t * 0.0009)
    const top = cy - R
    const bot = cy + R
    const ends = [
      { x: cx, y: top, ang: -Math.PI / 2 },
      { x: cx, y: bot, ang: Math.PI / 2 }
    ]
    for (const [yf, hf] of CROSS_BARS) {
      const y = top + (bot - top) * yf
      const hl = R * hf
      ends.push({ x: cx - hl, y, ang: Math.PI }, { x: cx + hl, y, ang: 0 })
    }
    g.save()
    g.lineCap = 'round'
    g.strokeStyle = 'rgba(220,175,105,' + (0.05 * pulse).toFixed(3) + ')'
    g.fillStyle = 'rgba(220,175,105,' + (0.05 * pulse).toFixed(3) + ')'
    g.lineWidth = 17
    crossLines(g, cx, top, bot, R)
    for (const e of ends) trefoil(g, e.x, e.y, e.ang, 6)
    g.strokeStyle = 'rgba(224,182,112,' + (0.17 * pulse).toFixed(3) + ')'
    g.fillStyle = 'rgba(224,182,112,' + (0.17 * pulse).toFixed(3) + ')'
    g.lineWidth = 5
    crossLines(g, cx, top, bot, R)
    for (const e of ends) trefoil(g, e.x, e.y, e.ang, 5.5)
    g.restore()
  }

  function paintBackground(t) {
    if (!canvas) return
    if (document.hidden) {
      // tab hidden: skip frames but keep the loop alive at low cost
      smokeRAF = requestAnimationFrame(paintBackground)
      return
    }
    const g = canvas.getContext('2d')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.fillStyle = 'rgba(10,8,5,0.30)'
    g.fillRect(0, 0, bgW, bgH)

    // soft light shafts from above
    for (const sh of shafts) {
      const x = sh.x + Math.sin(t * 0.00008 + sh.phase) * 24
      const grad = g.createLinearGradient(0, 0, 0, bgH * 0.85)
      grad.addColorStop(0, 'rgba(255,226,172,' + sh.alpha.toFixed(3) + ')')
      grad.addColorStop(1, 'rgba(255,226,172,0)')
      g.fillStyle = grad
      g.fillRect(x - sh.w / 2, 0, sh.w, bgH * 0.85)
    }

    // ambient haze
    for (const p of puffs) {
      p.y -= p.speed
      if (p.y < -p.r) {
        p.y = bgH + p.r
        p.bx = Math.random() * bgW
      }
      const x = p.bx + Math.sin(t * p.swayFreq + p.phase) * p.swayAmp
      const grad = g.createRadialGradient(x, p.y, 0, x, p.y, p.r)
      grad.addColorStop(0, 'rgba(150,140,165,' + p.alpha.toFixed(3) + ')')
      grad.addColorStop(1, 'rgba(150,140,165,0)')
      g.fillStyle = grad
      g.beginPath()
      g.arc(x, p.y, p.r, 0, Math.PI * 2)
      g.fill()
    }

    paintMaroniteCross(g, t)

    // incense scattered across the field
    for (const c of incense) {
      c.y += c.vy
      c.x += c.drift
      if (c.y < -c.r) {
        c.y = bgH + c.r
        c.x = Math.random() * bgW
      }
      if (c.x < -c.r) c.x = bgW + c.r
      if (c.x > bgW + c.r) c.x = -c.r
      const a = c.alpha * (0.45 + 0.55 * Math.sin(t * c.flick + c.phase))
      if (a <= 0.004) continue
      const grad = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r)
      grad.addColorStop(0, 'rgba(208,190,165,' + a.toFixed(3) + ')')
      grad.addColorStop(1, 'rgba(208,190,165,0)')
      g.fillStyle = grad
      g.beginPath()
      g.arc(c.x, c.y, c.r, 0, Math.PI * 2)
      g.fill()
    }

    // golden dust motes drifting in the light
    for (let i = 0; i < dust.length; i++) {
      const e = dust[i]
      e.life++
      e.y -= e.vy
      e.x += e.drift + Math.sin(t * e.swayFreq + e.phase) * 0.5
      if (e.life > e.max || e.y < -16) {
        dust[i] = newDust(bgW, bgH, false)
        continue
      }
      const fadeIn = Math.min(1, e.life / 70)
      const fadeOut = Math.min(1, (e.max - e.life) / 180)
      const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * e.flick + e.phase * 2))
      const a = fadeIn * fadeOut * tw
      if (a <= 0.02) continue
      const h = e.hue
      if (e.big) {
        const br = e.s * 6
        const grad = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, br)
        grad.addColorStop(0, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',' + (0.16 * a).toFixed(3) + ')')
        grad.addColorStop(1, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',0)')
        g.fillStyle = grad
        g.beginPath()
        g.arc(e.x, e.y, br, 0, Math.PI * 2)
        g.fill()
      } else {
        const r = e.s * 2.8
        const grad = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, r)
        grad.addColorStop(0, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',' + (0.9 * a).toFixed(3) + ')')
        grad.addColorStop(0.5, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',' + (0.26 * a).toFixed(3) + ')')
        grad.addColorStop(1, 'rgba(' + h[0] + ',' + h[1] + ',' + h[2] + ',0)')
        g.fillStyle = grad
        g.beginPath()
        g.arc(e.x, e.y, r, 0, Math.PI * 2)
        g.fill()
      }
    }

    smokeRAF = requestAnimationFrame(paintBackground)
  }

  function resize() {
    if (!canvas) return
    const box = canvas.parentElement
    if (!box) return
    cancelAnimationFrame(smokeRAF)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    bgW = box.clientWidth
    bgH = box.clientHeight
    if (!bgW || !bgH) return
    canvas.width = Math.floor(bgW * dpr)
    canvas.height = Math.floor(bgH * dpr)
    seedBackdrop(bgW, bgH)
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    paintBackground(0)
    if (reduceMotion) {
      cancelAnimationFrame(smokeRAF)
    }
  }

  function mount(canvasEl) {
    canvas = canvasEl
    resize()
    onVisibility = () => {
      // relaunch the loop if it ever died while hidden
      if (!document.hidden && !smokeRAF) paintBackground(performance.now())
    }
    document.addEventListener('visibilitychange', onVisibility)
  }

  function destroy() {
    cancelAnimationFrame(smokeRAF)
    smokeRAF = 0
    canvas = null
    if (onVisibility) document.removeEventListener('visibilitychange', onVisibility)
    onVisibility = null
  }

  return { mount, resize, destroy }
}

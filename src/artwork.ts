import type { Board, Side } from './model'
export type Solid = {
  x: number
  y: number
  w: number
  h: number
  z: number
  base: number
  color: string
  round: boolean
}
const colors = {
  dark: ['#191b20', '#44454b', '#22252a', '#393c3f', '#171a1e'],
  ic: ['#25282b', '#404348', '#34373b', '#272929'],
  silver: ['#717378', '#ececee', '#b2b4b6', '#e2e2db', '#8b8c8c', '#fcfcf9', '#868789'],
  gold: ['#a76a1d', '#fbd180', '#ffefb3', '#d2993e', '#f4cb77', '#fff3b0', '#a86b26'],
  ceramic: ['#7c5634', '#e3bd85', '#c7965f', '#af7f4f'],
  plastic: ['#0e1117', '#33363b', '#202227', '#13151b'],
}
type Material = keyof typeof colors
export const defaultLayers = { silk: true, parts: true, tracks: true }
export type BoardLayers = typeof defaultLayers
export function artwork(board: Board, side: Side, layers = defaultLayers) {
  const { width: W, height: H } = board,
    demo = !!board.demo
  const scale = Math.min(42, 2600 / Math.max(W, H))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(W * scale))
  canvas.height = Math.max(1, Math.round(H * scale))
  const c = canvas.getContext('2d')!
  c.scale(canvas.width / W, canvas.height / H)
  const solids: Solid[] = []
  let seed = 21405
  function rnd() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const silk = layers.silk ? '#e2ebe2' : 'transparent'
  function rect(
    x: number,
    y: number,
    w: number,
    h: number,
    fill: string | CanvasGradient,
    r = 0,
    stroke?: string,
    l = 0.12
  ) {
    c.beginPath()
    c.roundRect(x - w / 2, y - h / 2, w, h, r)
    c.fillStyle = fill
    c.fill()
    if (stroke) {
      c.lineWidth = l
      c.strokeStyle = stroke
      c.stroke()
    }
  }
  function circle(x: number, y: number, r: number, fill: string | CanvasGradient, stroke?: string, l = 0.14) {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = fill
    c.fill()
    if (stroke) {
      c.strokeStyle = stroke
      c.lineWidth = l
      c.stroke()
    }
  }
  function line(coords: number[], stroke: string, l = 0.12) {
    c.strokeStyle = stroke
    c.lineWidth = l
    c.lineJoin = 'round'
    c.beginPath()
    c.moveTo(coords[0], coords[1])
    for (let i = 2; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1])
    c.stroke()
  }
  function label(t: string, x: number, y: number, size = 1, angle = 0, fill = silk, weight = 600) {
    if (!layers.silk && fill === silk) return
    c.save()
    c.translate(x, y)
    c.rotate((angle * Math.PI) / 180)
    c.scale(0.05, 0.05)
    c.fillStyle = fill
    c.font = weight + ' ' + size * 20 + 'px Arial,sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(t, 0, 0)
    c.restore()
  }
  function paint(x: number, y: number, w: number, h: number, m: Material) {
    const g = c.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h * 0.1)
    colors[m].forEach((k, i) => g.addColorStop(i / (colors[m].length - 1), k))
    return g
  }
  function solid(x: number, y: number, w: number, h: number, z: number, m: Material, r = 0.08, base = 0) {
    const round = r >= Math.min(w, h) / 2
    if (!base && z > 0.22) {
      rect(x + 0.12 * z, y + 0.18 * z, w + 0.23 * z, h + 0.27 * z, '#020a0e50', r + 0.2 * z)
      rect(x + 0.04 * z, y + 0.08 * z, w + 0.1 * z, h + 0.13 * z, '#04060b80', r + 0.1 * z)
    }
    rect(x, y, w, h, paint(x, y, w, h, m), r, colors[m][0], 0.045)
    if (z > 0.6) line([x - w * 0.43, y - h / 2 + 0.06, x + w * 0.43, y - h / 2 + 0.06], '#ffffff44', 0.08)
    solids.push({ x, y, w, h, z, base, color: colors[m][m === 'silver' ? 2 : 0], round })
  }
  function via(x: number, y: number, r = 0.19) {
    circle(x, y, r, '#091d1b', '#578c79', 0.053)
    circle(x, y, r * 0.64, '#0b1c19', '#172e27', 0.05)
  }
  function passive(x: number, y: number, vert = false, cap = false, s = 1) {
    const w = vert ? 1 : 2.05,
      h = vert ? 2.05 : 1
    solid(x, y, w * s, h * s, 0.52 * s, 'silver')
    solid(
      x,
      y,
      (vert ? 1 : 1.22) * s,
      (vert ? 1.22 : 1) * s,
      0.18 * s,
      cap ? 'ceramic' : 'dark',
      0.06,
      0.52 * s
    )
    if (!cap && s > 0.95) label('102', x, y, 0.42, vert ? 90 : 0, '#ddddcc')
  }
  function chip(x: number, y: number, w: number, n: number, name: string) {
    rect(x, y, w + 3.85, w + 3.85, 'transparent', 0.22, silk, 0.13)
    for (let side = -1; side <= 1; side += 2)
      for (let i = 0; i < n; i++) {
        const d = ((i - (n - 1) / 2) * (w - 1.1)) / n,
          k = w / 2 + 1
        solid(x + k * side, y + d, 2.2, 0.3, 0.19, 'silver', 0.09)
        solid(x + d, y + k * side, 0.3, 2.2, 0.19, 'silver', 0.09)
        solid(x + side * (k - 0.61), y + d, 1, 0.22, 0.44, 'silver', 0.03, 0.18)
        solid(x + d, y + side * (k - 0.61), 0.22, 1, 0.44, 'silver', 0.03, 0.18)
      }
    solid(x, y, w, w, 1.52, 'ic', 0.36)
    circle(x - w * 0.41, y - w * 0.41, 0.38, '#222729', '#505158')
    circle(x - w / 2 - 2.3, y - w / 2 - 2.1, 0.35, silk)
    label('ST', x - 3.9, y - 3.5, 2.4, 0, '#a9adb2', 850)
    label('ARM', x + 3.7, y - 3.4, 1.22, 0, '#919599', 500)
    label(name, x, y - 0.75, 1.42, 0, '#bcbfbb')
    label('VGT6   991U3', x, y + 1.1, 1.04, 0, '#989b99', 500)
    label('CHN   416', x, y + 2.55, 1, 0, '#989b99', 500)
    for (let i = 0; i < 64; i++)
      if (rnd() > 0.45) rect(x + 3 + (i % 8) * 0.22, y + 3 + Math.floor(i / 8) * 0.22, 0.21, 0.21, '#929595')
  }
  function dip(x: number, y: number, n: number) {
    for (let d = -1; d < 2; d += 2)
      for (let i = 0; i < n; i++) solid(x + d * 2.65, y + (i - (n - 1) / 2) * 1.1, 1.48, 0.51, 0.38, 'silver')
    solid(x, y, 4.25, n * 1.1 + 0.4, 1.3, 'ic')
    circle(x - 1.52, y - n * 0.55 + 0.42, 0.22, '#15191b')
    label('393', x, y, 1, 90, '#999')
  }
  const bg = c.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#216259')
  bg.addColorStop(0.46, '#16483f')
  bg.addColorStop(1, '#0a332f')
  rect(W / 2, H / 2, W, H, bg)
  if (demo) {
    rect(43, 28, 84.75, 54.75, 'transparent', 2.65, '#528576', 0.13)
    for (let i = 0; i < 230; i++) {
      const x = 46 + (rnd() - 0.5) * 14,
        y = 27 + (rnd() - 0.5) * 14,
        tx = 3 + rnd() * 80,
        ty = 2 + rnd() * 52
      const d = Math.min(Math.abs(tx - x), Math.abs(ty - y))
      const coords =
        i % 2
          ? [x, y, tx - Math.sign(tx - x) * d, y, tx, y + Math.sign(ty - y) * d, tx, ty]
          : [x, y, x, ty - Math.sign(ty - y) * d, x + Math.sign(tx - x) * d, ty, tx, ty]
      const r = 0.14 + rnd() * 0.1
      if (layers.tracks) {
        line(coords, '#051d1b70', 0.28)
        line(coords, '#47867565', 0.13)
        via(tx, ty, r)
      }
    }
    for (let i = 0; i < 28; i++)
      for (let j = 0; j < 2; j++) {
        const x = 8.65 + i * 2.54,
          y = j ? 53.2 : 2.8
        if (layers.tracks)
          line(
            [
              x,
              y,
              x,
              y + (j ? -1 : 1) * (3 + (i % 5)),
              x + (x > 44 ? -1 : 1) * 6,
              y + (j ? -1 : 1) * (9 + (i % 5)),
            ],
            '#488874',
            0.15
          )
        rect(x, y, 2.54, 2.54, 'transparent', 0.05, silk, 0.085)
        circle(x, y, 0.91, paint(x, y, 1.7, 1.7, 'gold'))
        circle(x, y, 0.54, '#091914', '#b08245', 0.12)
        const name = (
          j
            ? [
                'GND',
                '5V',
                '3V3',
                'B7',
                'B6',
                'B5',
                'B4',
                'B3',
                'D7',
                'D6',
                'D5',
                'D4',
                'D3',
                'D2',
                'C12',
                'C11',
                'C10',
                'A15',
                'A14',
                'A13',
                'A12',
                'A11',
                'A10',
                'A9',
                'A8',
                'C9',
                'C8',
                'GND',
              ]
            : [
                'GND',
                'VCC',
                'E2',
                'E3',
                'E4',
                'E5',
                'E6',
                'C13',
                'C14',
                'C15',
                'H0',
                'H1',
                'RST',
                'C0',
                'C1',
                'C2',
                'C3',
                'A0',
                'A1',
                'A2',
                'A3',
                'A4',
                'A5',
                'A6',
                'A7',
                'B0',
                'B1',
                '3V3',
              ]
        )[i]
        label(name, x, y + (j ? -3 : 3), 0.84, -90)
      }
    for (const x of [4, 82])
      for (const y of [4, 52]) {
        circle(x, y, 3.03, 'transparent', silk, 0.14)
        circle(x, y, 2.68, paint(x, y, 5, 5, 'gold'))
        circle(x, y, 1.76, '#102223', '#855b28', 0.15)
        for (let i = 0; i < 12; i++)
          circle(x + Math.cos(i * 0.524) * 2.28, y + Math.sin(i * 0.524) * 2.28, 0.12, '#8b682e')
      }
    if (side === 'top') {
      label('PROBE     /     F4 CORE', 21, 9.5, 1.65, 0, silk, 700)
      label('REV A', 72, 9.5, 1.1)
      label('U1', 37.5, 16.6, 0.95)
      label('U2', 19.2, 14.2)
      label('USB', 4.5, 19)
      label('BOOT', 64, 33.2)
      label('RESET', 26, 45)
      label('Y1', 30, 24.4)
      label('SWD', 81.6, 8.3)
      if (layers.parts) {
        chip(46, 27, 14.4, 25, 'STM32F407')
        for (let i = 0; i < 10; i++) {
          passive(38 + i * 1.77, 12.5, true, i % 3 !== 0, 0.89)
          passive(38 + i * 1.77, 39, true, i % 3 !== 0, 0.85)
          if (i % 2 === 0) label('C' + (18 + i), 38 + i * 1.77, 10.1, 0.72, -90)
        }
        for (let i = 0; i < 9; i++) {
          passive(34.6, 19.5 + i * 1.83, false, i % 3 === 0, 0.79)
          passive(57.7, 19.6 + i * 1.83, false, i % 2 === 0, 0.94)
        }
        for (let i = 0; i < 4; i++) {
          passive(11 + i * 2.2, 12.5, true, i > 1)
          passive(11 + i * 2.6, 35, true, i < 2, 1.21)
          passive(11 + i * 2.6, 38.6, false, false, 0.92)
          passive(68, 16 + i * 2, false, i > 1)
          passive(68, 37 + i * 1.6, false, i > 1, 0.86)
          passive(61 + i * 1.95, 10.8, true, true, 0.94)
        }
        for (const x of [3.3, 6.6]) {
          passive(x, 14.8, true, true, 1.35)
          passive(x, 35.8, true, true, 1.3)
        }
        for (let i = 0; i < 6; i++) passive(11, 23.4 + i * 1.36, false, i < 2, 0.82)
        dip(64, 25.5, 7)
        dip(20.5, 29.5, 4)
        dip(73, 40, 4)
        label('U4', 64, 20)
        label('U5', 73, 36.4)
        label('U3', 20.5, 33.2)
        solid(20.5, 17.45, 4.6, 3, 0.24, 'silver')
        for (let i = 0; i < 3; i++) solid(18.2 + i * 2.3, 22.75, 1.02, 2.8, 0.43, 'silver')
        solid(20.5, 20, 6.7, 3.82, 1.6, 'ic', 0.24)
        label('1117–33', 20.5, 20, 0.99, 0, '#b0ada6')
        passive(14, 20, true, true, 1.65)
        passive(26.6, 21, true, true, 1.57)
        for (const y of [27.3, 32.8]) solid(30, y, 3.2, 1.55, 0.3, 'silver')
        solid(30, 30, 4, 7.3, 1.05, 'silver', 1.3)
        rect(30, 30, 3.35, 6.62, '#c4c7c1', 1, '#8e9191')
        label('8.000', 30, 30, 1.1, -90, '#55595b')
        passive(26.1, 27, false, true)
        passive(26.1, 32, false, true)
        for (const x of [26, 62]) {
          const y = x === 26 ? 40 : 37.5
          for (const dx of [-3, 3]) for (const dy of [-2, 2]) solid(x + dx, y + dy, 1.5, 1.07, 0.24, 'silver')
          solid(x, y, 6, 6, 1.12, 'dark', 0.36)
          solid(x, y, 5.65, 5.65, 0.21, 'silver', 0.35, 1.12)
          for (const dx of [-2.13, 2.13])
            for (const dy of [-2.13, 2.13]) circle(x + dx, y + dy, 0.35, '#252627')
          solid(x, y, 3.32, 3.32, 1.3, 'plastic', 2, 1.33)
        }
        for (let i = 0; i < 14; i++)
          for (let j = 0; j < 2; j++) {
            const x = 80.2 + j * 2.54,
              y = 11.55 + i * 2.54
            solid(x, y, 2.49, 2.49, 2.18, 'plastic', 0.28)
            solid(x, y, 0.69, 0.69, 3.3, 'gold', 0.02, 2.18)
            if (!j) label('P' + i, 76.8, y, 0.82)
          }
        for (let i = 0; i < 4; i++) {
          solid(70.6 + i * 1.65, 27, 1.05, 1.6, 0.13, 'silver')
          solid(70.6 + i * 1.65, 23.8, 1.05, 1.6, 0.13, 'silver')
        }
        solid(73, 25.5, 5.7, 2.8, 0.84, 'ic')
        for (let i = 0; i < 2; i++) {
          const x = 10 + i * 4
          solid(x, 42, 2.65, 1.35, 0.38, 'silver')
          rect(x, 42, 1.65, 1.3, i ? '#d6eaff' : '#c9ffc1', 0.15)
          circle(x, 42, 0.47, i ? '#39a4ff' : '#21f978')
          const light = c.createRadialGradient(x, 42, 0.1, x, 42, 2.9)
          light.addColorStop(0, i ? '#51bbffbb' : '#73ff76bb')
          light.addColorStop(1, '#00000000')
          circle(x, 42, 2.9, light)
          label(i ? 'D1' : 'PWR', x, 44.1, 0.85)
        }
        for (let i = 0; i < 6; i++) passive(38.9 + i * 2.88, 44.7, false, i > 3, 1.05)
        label('C16', 26.5, 24.4, 0.84)
        label('J1', 9, 20.8, 0.9)
        for (let i = 0; i < 12; i++) solid(8.1, 24.25 + i * 0.5, 1.7, 0.27, 0.26, 'silver')
        solid(4, 27, 8, 10, 3.04, 'silver', 0.45)
        line([0.6, 22.2, 0.6, 31.8], '#fff9ed', 0.18)
        for (const y of [24, 30]) {
          rect(4.7, y, 2, 0.86, '#6b7175', 0.27)
          rect(4.55, y, 1.47, 0.55, '#babfc1', 0.2)
        }
      }
      for (const cp of board.components.filter((cp) => cp.ref.startsWith('TP'))) {
        circle(cp.x, cp.y, 1.19, '#0a302a', silk, 0.11)
        circle(cp.x, cp.y, 0.95, paint(cp.x, cp.y, 1.9, 1.9, 'gold'))
        label(cp.ref, cp.x, cp.y + (cp.y > 38 ? 2.05 : -1.98), 0.89)
      }
      label('STM32F407', 45, 42.35, 1.46)
    } else {
      c.save()
      c.translate(W, 0)
      c.scale(-1, 1)
      label('PROBE  /  STM32F407', 43, 26, 3.1)
      label('F4 CORE     •     REV A', 43, 31, 1.65)
      c.restore()
    }
  } else {
    const t = layers.tracks ? board.tracks.filter((t) => t.side === side) : []
    for (const p of t) line([p.x1, p.y1, p.x2, p.y2], '#518b79', Math.max(0.08, p.width))
    for (const cp of board.components) {
      const { x, y, w, h, rotation } = cp
      if (cp.side === side) {
        c.save()
        c.translate(x, y)
        c.rotate((rotation * Math.PI) / 180)
        rect(0, 0, w + 0.4, h + 0.4, 'transparent', 0.07, silk, 0.12)
        if (side === 'bottom') c.scale(-1, 1)
        label(cp.ref, 0, -h / 2 - 0.75, Math.min(1.15, Math.max(0.6, w * 0.43)))
        c.restore()
      }
      for (const pad of cp.pads) {
        if ((pad.side ?? cp.side) !== side) continue
        c.save()
        c.translate(pad.x, pad.y)
        c.rotate((pad.rotation * Math.PI) / 180)
        rect(0, 0, pad.w, pad.h, paint(0, 0, pad.w, pad.h, 'gold'), 0.1)
        c.restore()
      }
      if (cp.side !== side || !layers.parts) continue
      const flip = Math.abs(Math.sin((rotation * Math.PI) / 180)) > 0.7
      const a = flip ? h : w,
        b = flip ? w : h
      if (!/^TP|^H\d/.test(cp.ref) && cp.pads.length > 1 && Math.min(w, h) > 0.1 && cp.rotation % 90 === 0) {
        solid(
          x,
          y,
          a * 0.72,
          b * 0.72,
          Math.min(1.45, Math.max(0.25, b * 0.38)),
          /^C/.test(cp.ref) ? 'ceramic' : 'ic'
        )
        if (Math.min(a, b) > 3) label(cp.ref, x, y, Math.min(1.4, a * 0.16), 0, '#c2c5c8')
      }
    }
  }
  return { canvas, solids }
}

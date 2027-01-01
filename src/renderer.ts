import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { artwork, defaultLayers, type BoardLayers } from './artwork'
import type { Board, Side, Point } from './model'

function drawSide(b: Board, side: Side, layers: BoardLayers) {
  const { canvas, solids } = artwork(b, side, layers)
  const { width: W, height: H } = b
  const group = new T.Group()
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  const skin = new T.MeshStandardMaterial({ map: tex, roughness: 0.65, metalness: 0.05 })
  const paths = new T.Shape()
  const r = b.demo ? 2.6 : Math.min(W, H) * 0.012
  paths.moveTo(r, 0)
  paths.lineTo(W - r, 0)
  paths.quadraticCurveTo(W, 0, W, r)
  paths.lineTo(W, H - r)
  paths.quadraticCurveTo(W, H, W - r, H)
  paths.lineTo(r, H)
  paths.quadraticCurveTo(0, H, 0, H - r)
  paths.lineTo(0, r)
  paths.quadraticCurveTo(0, 0, r, 0)
  if (b.demo)
    for (const x of [4, 82])
      for (const y of [4, 52]) {
        const p = new T.Path()
        p.absarc(x, y, 1.72, 0, 2 * Math.PI, true)
        paths.holes.push(p)
      }
  if (side === 'top') {
    const body = new T.ExtrudeGeometry(paths, {
      depth: 1.57,
      steps: 1,
      bevelEnabled: false,
      curveSegments: 20,
    })
    body.translate(-W / 2, -H / 2, -0.785)
    group.add(new T.Mesh(body, new T.MeshStandardMaterial({ color: 0x183e37, roughness: 0.79 })))
  }
  const plane = new T.ShapeGeometry(paths, 20)
  const uv = plane.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / W, uv.getY(i) / H)
  plane.translate(-W / 2, -H / 2, 0.8)
  group.add(new T.Mesh(plane, skin))
  const edges: T.BufferGeometry[] = [],
    tops: T.BufferGeometry[] = []
  for (const s of solids.slice(0, 6000)) {
    const { x, y, w, h, z, base, color, round } = s
    const a = x - W / 2,
      d = H / 2 - y
    const g = round
      ? new T.CylinderGeometry(w / 2, w / 2, z, 24).rotateX(Math.PI / 2)
      : new T.BoxGeometry(w, h, z)
    g.translate(a, d, 0.8 + z / 2 + base)
    const shade = new T.Color(color)
    const attr = new T.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3)
    for (let i = 0; i < attr.count; i++) attr.setXYZ(i, shade.r, shade.g, shade.b)
    g.setAttribute('color', attr)
    edges.push(g)
    const top = round ? new T.CircleGeometry(w / 2, 24) : new T.PlaneGeometry(w, h)
    top.translate(a, d, 0.808 + z + base)
    const pos = top.getAttribute('position'),
      m = top.getAttribute('uv')
    for (let i = 0; i < m.count; i++) m.setXY(i, 0.5 + pos.getX(i) / W, 0.5 + pos.getY(i) / H)
    tops.push(top)
  }
  if (edges.length) {
    group.add(
      new T.Mesh(
        mergeGeometries(edges),
        new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.31, roughness: 0.39 })
      )
    )
    group.add(
      new T.Mesh(
        mergeGeometries(tops),
        new T.MeshStandardMaterial({ map: tex, roughness: 0.46, metalness: 0.15 })
      )
    )
  }
  if (b.demo && side === 'top' && layers.parts) {
    const port = (x: number, z: number, w: number, h: number, color: number) => {
      const mesh = new T.Mesh(new T.BoxGeometry(0.05, w, h), new T.MeshStandardMaterial({ color }))
      mesh.position.set(x, 1, z)
      group.add(mesh)
    }
    port(-43, 2.32, 8.85, 2.42, 0x18181b)
    port(-43.05, 2.36, 6.98, 0.48, 0x454546)
  }
  if (side === 'bottom') {
    group.rotation.y = Math.PI
    group.scale.x = -1
  }
  return {
    group,
    repaint(next: BoardLayers) {
      // Silk and traces share one texture across the board and component tops.
      tex.image = artwork(b, side, next).canvas
      tex.needsUpdate = true
    },
  }
}

export function dispose(obj: T.Object3D) {
  obj.traverse((x) => {
    if (x instanceof T.Mesh || x instanceof T.Line) {
      x.geometry.dispose()
      for (const m of [x.material].flat()) {
        m.map?.dispose()
        m.dispose()
      }
    }
  })
}
export type View = {
  side: Side
  flat: boolean
  zoom: number
  tilt: number
  roll: number
  dx: number
  dy: number
}
export const defaultView = (side: Side = 'top', flat = false): View => ({
  side,
  flat,
  zoom: 1,
  tilt: -0.48,
  roll: 0.145,
  dx: 0,
  dy: 0,
})
export const boardScale = (b: Board, w: number, h: number) =>
  Math.min((0.84 * w) / b.width, (Math.max(50, h - 122) * 0.76) / b.height)
export function detailView(board: Board, p: Point, w: number, h: number, flat = false): View {
  const target = defaultView(p.side, flat)
  const scale = boardScale(board, w, h)
  const zoom = Math.max(1.7, Math.min(6, (Math.min(w, h) * 0.48) / (scale * 14)))
  const offset = new T.Vector3(p.x - board.width / 2, board.height / 2 - p.y, p.side === 'top' ? 0.82 : -0.82)
  offset.applyEuler(
    new T.Euler(flat ? 0 : target.tilt, p.side === 'top' ? 0 : Math.PI, flat ? 0 : target.roll, 'XZY')
  )
  return { ...target, zoom, dx: -offset.x * scale * zoom, dy: offset.y * scale * zoom }
}
export function orientation(v: View) {
  return { x: v.flat ? 0 : v.tilt, y: v.side === 'bottom' ? Math.PI : 0, z: v.flat ? 0 : v.roll }
}
export function engine(host: HTMLDivElement, b: Board) {
  const canvas = document.createElement('canvas')
  const webgl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  const render = webgl ? new T.WebGLRenderer({ canvas, context: webgl, alpha: true, antialias: true }) : null
  const ctx = !webgl ? canvas.getContext('2d') : null
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10000)
  const parent = new T.Group()
  let shell: T.Group | undefined
  const textures: Partial<Record<Side, HTMLCanvasElement>> = {}
  const sky = new T.HemisphereLight(0xf2f7ff, 0xe6f2ff, 2.2)
  const light = new T.DirectionalLight(0xfffcf1, 2.2)
  let faces: ReturnType<typeof drawSide>[] = []
  function build(layers: BoardLayers) {
    faces = [drawSide(b, 'top', layers), drawSide(b, 'bottom', layers)]
    for (const face of faces) parent.add(face.group)
  }
  if (render) {
    build(defaultLayers)
    scene.add(parent)
    light.position.set(-50, -28, 84)
    scene.add(sky, light)
    render.setPixelRatio(Math.min(2, devicePixelRatio))
  }
  host.appendChild(canvas)
  let bleed = 0,
    width = 0,
    height = 0,
    ratio = 1,
    state = defaultView()
  const project = (p: Point) => {
    const v = new T.Vector3(p.x - b.width / 2, b.height / 2 - p.y, p.side === 'top' ? 0.82 : -0.82)
    v.applyMatrix4(parent.matrixWorld)
    return { x: width / 2 + ratio * v.x, y: height / 2 - ratio * v.y }
  }
  let activeLayers = defaultLayers
  function draw(view: View, model?: T.Group, dark = false, layers = defaultLayers, pose = orientation(view)) {
    if (activeLayers !== layers) {
      if (!render) {
        delete textures.top
        delete textures.bottom
      } else if (layers.parts !== activeLayers.parts) {
        for (const face of faces) {
          parent.remove(face.group)
          dispose(face.group)
        }
        build(layers)
      } else {
        for (const face of faces) face.repaint(layers)
      }
      activeLayers = layers
    }
    sky.intensity = dark ? 1.68 : 1.95
    light.intensity = dark ? 2.35 : 2.08
    state = view
    const w = host.clientWidth,
      h = host.clientHeight
    if (w <= 0 || h <= 0) return
    // Overscan behind floating panes; keep picking, projections and fitting in workspace coordinates.
    const gutter = render && innerWidth > 680 ? Math.max(0, Math.ceil((innerWidth - w) / 2)) : 0
    if (w !== width || h !== height || gutter !== bleed) {
      bleed = gutter
      width = w
      height = h
      if (render) {
        render.setSize(w + 2 * bleed, h, false)
        canvas.style.width = w + 2 * bleed + 'px'
        canvas.style.marginLeft = -bleed + 'px'
      } else {
        canvas.width = w * 2
        canvas.height = h * 2
      }
    }
    if (shell !== model) {
      if (shell) parent.remove(shell)
      shell = model
      if (shell) parent.add(shell)
    }
    const plan = view.flat || !render
    if (shell) shell.visible = !plan
    ratio = boardScale(b, w, h) * view.zoom
    const rad = Math.max(1000, b.width * 5, b.height * 5)
    camera.left = -(w / 2 + bleed) / ratio
    camera.right = -camera.left
    camera.top = h / (2 * ratio)
    camera.bottom = -camera.top
    camera.position.set(0, 0, rad)
    camera.far = rad * 2
    camera.updateProjectionMatrix()
    parent.rotation.set(render ? pose.x : 0, pose.y, render ? pose.z : 0, 'XZY')
    parent.position.set(view.dx / ratio, -view.dy / ratio, 0)
    parent.updateMatrixWorld(true)
    if (render) render.render(scene, camera)
    else if (ctx) {
      const im = (textures[view.side] ??= artwork(b, view.side, layers).canvas)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, w * 2, h * 2)
      ctx.translate(w + view.dx * 2, h + view.dy * 2)
      ctx.scale(view.side === 'bottom' ? -2 : 2, 2)
      ctx.drawImage(im, (-b.width / 2) * ratio, (-b.height / 2) * ratio, b.width * ratio, b.height * ratio)
    }
  }
  return {
    draw,
    project,
    flatOnly: !render,
    scale: () => ratio,
    view: () => state,
    close() {
      if (shell) parent.remove(shell)
      dispose(parent)
      render?.dispose()
      render?.forceContextLoss()
      canvas.remove()
    },
  }
}

import * as THREE from 'three'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import type { Part, StepResult } from './occt.worker'

async function readStep(data: ArrayBuffer): Promise<THREE.BufferGeometry[]> {
  const worker = new Worker(new URL('./occt.worker.ts', import.meta.url), { type: 'module' })
  let timer: number | undefined
  try {
    const parts = await new Promise<Part[]>((resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error('STEP 解析超时，请尝试简化装配。')), 120_000)
      worker.onerror = () => reject(new Error('本地 STEP 解析器初始化失败。'))
      worker.onmessage = ({ data }: MessageEvent<StepResult>) => {
        if ('error' in data) reject(new Error(data.error))
        else resolve(data.parts)
      }
      worker.postMessage(data, [data])
    })
    return parts
      .filter((part) => part.index.length > 0)
      .map(({ positions, normals, index }) => {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        geometry.setIndex(new THREE.BufferAttribute(index, 1))
        if (normals?.length === positions.length) {
          geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
        } else {
          geometry.computeVertexNormals()
        }
        return geometry
      })
  } finally {
    window.clearTimeout(timer)
    worker.terminate()
  }
}

function readStl(data: ArrayBuffer) {
  // STLLoader allocates arrays using the header count. Check the binary length first.
  const prefix = new TextDecoder('ascii').decode(data.slice(0, 9))
  const exactSize =
    data.byteLength >= 84 && 84 + new DataView(data).getUint32(80, true) * 50 === data.byteLength
  if (!exactSize && !prefix.includes('solid')) throw new Error('STL 文件不完整或格式无效。')
  try {
    const geometry = new STLLoader().parse(data)
    geometry.computeVertexNormals()
    return geometry
  } catch {
    throw new Error('STL 解析失败，请检查文件是否完整。')
  }
}

/** The imported body is centred as a whole, preserving each part's relative placement. */
export async function loadMechanical(file: File): Promise<THREE.Group> {
  if (!/\.(stl|step|stp)$/i.test(file.name)) throw new Error('请选择 STL、STEP 或 STP 文件。')
  if (!file.size || file.size > 64 * 1024 * 1024) throw new Error('请使用非空且不超过 64 MiB 的结构文件。')
  const data = await file.arrayBuffer()
  const geometries = /\.stl$/i.test(file.name) ? [readStl(data)] : await readStep(data)
  const bounds = new THREE.Box3()
  let triangles = 0
  for (const geometry of geometries) {
    const xyz = geometry.getAttribute('position')
    const count = geometry.index?.count ?? xyz.count
    if (count % 3 !== 0 || !xyz.array.every(Number.isFinite)) throw new Error('结构模型包含无效的三角面。')
    triangles += count / 3
    geometry.computeBoundingBox()
    bounds.union(geometry.boundingBox!)
  }
  if (!triangles || bounds.isEmpty()) throw new Error('未找到可显示的结构面。')

  const center = bounds.getCenter(new THREE.Vector3())
  const model = new THREE.Group()
  model.name = file.name
  const shell = new THREE.MeshStandardMaterial({
    color: 0xb9d8ee,
    metalness: 0.08,
    roughness: 0.55,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const rim = new THREE.LineBasicMaterial({
    color: 0x6095be,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  })
  for (const geometry of geometries) {
    geometry.translate(-center.x, -center.y, -center.z)
    const mesh = new THREE.Mesh(geometry, shell)
    model.add(mesh)
    if (triangles < 60_000) {
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 29), rim)
      lines.raycast = () => {} // Decorative strokes must not close small apertures.
      mesh.add(lines)
    }
  }
  return model
}

/** Nearest vertical obstruction in mm. Coordinates are PCB-centred, +Y up in plan view. */
export function obstruction(model: THREE.Group, x: number, y: number, side: 'top' | 'bottom'): number | null {
  const sign = side === 'top' ? 1 : -1
  const origin = new THREE.Vector3(x, y, 0.8 * sign)
  const direction = new THREE.Vector3(0, 0, sign)
  model.updateWorldMatrix(true, true)
  // A parent may reorient the board for display. The shell's own offset stays in PCB space.
  if (model.parent) {
    origin.applyMatrix4(model.parent.matrixWorld)
    direction.transformDirection(model.parent.matrixWorld)
  }
  const ray = new THREE.Raycaster(origin, direction)
  const hit = ray.intersectObject(model, true)[0]
  if (!hit) return null
  const point = model.parent ? model.parent.worldToLocal(hit.point) : hit.point
  return Math.max(0, sign * point.z - 0.8)
}

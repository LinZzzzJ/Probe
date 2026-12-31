import init from 'occt-import-js'
import wasmUrl from 'occt-import-js/dist/occt-import-js.wasm?url'

export type Part = { positions: Float32Array; normals?: Float32Array; index: Uint32Array }
export type StepResult = { parts: Part[] } | { error: string }

// One worker per import. Terminating it also releases the OpenCascade WASM heap.
self.onmessage = async (event: MessageEvent<ArrayBuffer>) => {
  try {
    const occt = await init({ locateFile: () => wasmUrl })
    const result = occt.ReadStepFile(new Uint8Array(event.data), {
      linearUnit: 'millimeter',
      linearDeflectionType: 'absolute_value',
      linearDeflection: 0.06,
      angularDeflection: 0.35,
    })
    if (!result.success || !result.meshes?.length) throw new Error()
    const indices = result.meshes.reduce((n, mesh) => n + mesh.index.array.length, 0)
    if (indices > 6_000_000 || result.meshes.length > 10_000) {
      self.postMessage({ error: '装配过于复杂，请先单独导出外壳或简化模型。' })
      return
    }
    const transfer: ArrayBuffer[] = []
    const parts = result.meshes.map(({ attributes, index }) => {
      const positions = new Float32Array(attributes.position.array)
      const normals = attributes.normal && new Float32Array(attributes.normal.array)
      const triangles = new Uint32Array(index.array)
      transfer.push(positions.buffer, triangles.buffer)
      if (normals) transfer.push(normals.buffer)
      return { positions, normals, index: triangles }
    })
    self.postMessage({ parts }, { transfer })
  } catch {
    self.postMessage({ error: 'STEP 解析失败，请检查模型是否包含可显示的实体。' })
  }
}

declare module 'occt-import-js' {
  interface MeshData {
    attributes: {
      position: { array: number[] }
      normal?: { array: number[] }
    }
    index: { array: number[] }
  }

  export default function init(options: { locateFile: (name: string) => string }): Promise<{
    ReadStepFile(
      input: Uint8Array,
      params: {
        linearUnit: 'millimeter'
        linearDeflectionType: 'absolute_value'
        linearDeflection: number
        angularDeflection: number
      }
    ): { success: boolean; meshes: MeshData[] }
  }>
}

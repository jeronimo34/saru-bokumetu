import { DataTexture, Mesh, MeshStandardMaterial, MeshToonMaterial, NearestFilter, Object3D, RGBAFormat } from 'three'

export function createToonGradient() {
  const gradient = new DataTexture(
    new Uint8Array([105, 105, 105, 255, 180, 180, 180, 255, 255, 255, 255, 255]),
    3, 1, RGBAFormat,
  )
  gradient.minFilter = NearestFilter
  gradient.magFilter = NearestFilter
  gradient.needsUpdate = true
  return gradient
}

export function setMaterialToon(object: Object3D, gradient: DataTexture) {
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    const converted = materials.map((material) => {
      if (!(material instanceof MeshStandardMaterial) || material.transparent) return material
      const toonMaterial = new MeshToonMaterial({ color: material.color, gradientMap: gradient, side: material.side })
      material.dispose()
      return toonMaterial
    })
    child.material = Array.isArray(child.material) ? converted : converted[0]
  })
}

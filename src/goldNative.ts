import { Mesh, MeshToonMaterial, type Object3D } from 'three'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'

export function createGoldNative(model: Object3D) {
  const gold = cloneSkeleton(model)
  gold.traverse((child) => {
    if (!(child instanceof Mesh)) return
    child.geometry = child.geometry.clone()
    const name = child.name.replaceAll('_', ' ')
    const color = /Eye|Pupil|Nose|Nostril|Smile/.test(name) ? undefined
      : /Face|Muzzle|Inner Ear/.test(name) ? 0xffdc76
        : /Brow|Ear|Foot/.test(name) ? 0xa86807
          : 0xe9aa16
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    const copies = materials.map((material) => {
      const copy = material.clone()
      if (color !== undefined && copy instanceof MeshToonMaterial) {
        copy.color.setHex(color)
        copy.emissive.setHex(0xffa500)
        copy.emissiveIntensity = 0.28
      }
      return copy
    })
    child.material = Array.isArray(child.material) ? copies : copies[0]
  })
  return gold
}

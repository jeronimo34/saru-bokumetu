import { Vector3 } from 'three'

type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number }

export function separateAgents(positions: Vector3[], dt: number, bounds: Bounds) {
  const offsets = positions.map(() => new Vector3())
  const minimumDistance = 2
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      let dx = positions[i].x - positions[j].x
      let dz = positions[i].z - positions[j].z
      const distance = Math.hypot(dx, dz)
      if (distance >= minimumDistance) continue
      if (distance === 0) {
        const angle = (i * 17 + j * 31) * 2.399963229728653
        dx = Math.cos(angle)
        dz = Math.sin(angle)
      } else {
        dx /= distance
        dz /= distance
      }
      const push = (minimumDistance - distance) / 2
      offsets[i].x += dx * push
      offsets[i].z += dz * push
      offsets[j].x -= dx * push
      offsets[j].z -= dz * push
    }
  }
  const moved = new Set<Vector3>()
  positions.forEach((position, index) => {
    const offset = offsets[index].clampLength(0, 3 * dt)
    const x = Math.max(bounds.minX, Math.min(bounds.maxX, position.x + offset.x))
    const z = Math.max(bounds.minZ, Math.min(bounds.maxZ, position.z + offset.z))
    if (x !== position.x || z !== position.z) moved.add(position)
    position.x = x
    position.z = z
  })
  return moved
}

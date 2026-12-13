export type Point = { x: number; z: number }
export type Obstacle = { minX: number; maxX: number; minZ: number; maxZ: number }
type GridBounds = { minX: number; maxX: number; minZ: number; maxZ: number }

export function nativeSpawnPosition(origin: Point, bounds: Obstacle, near: boolean, random: () => number = Math.random): Point {
  const x = near ? origin.x + (random() - 0.5) * 18 : bounds.minX + random() * (bounds.maxX - bounds.minX)
  const z = near ? origin.z + (random() - 0.5) * 18 : bounds.minZ + random() * (bounds.maxZ - bounds.minZ)
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, x)),
    z: Math.max(bounds.minZ, Math.min(bounds.maxZ, z)),
  }
}

export function pointInSector(origin: Point, target: Point, facing: number, radius: number, halfAngle: number) {
  const dx = target.x - origin.x
  const dz = target.z - origin.z
  const distance = Math.hypot(dx, dz)
  if (distance > radius) return false
  if (distance === 0) return true
  return (dx * Math.sin(facing) + dz * Math.cos(facing)) / distance >= Math.cos(halfAngle) - 1e-12
}

export function advanceTowards(distance: number, stopDistance: number, maxStep: number) {
  const step = Math.min(Math.max(0, distance - stopDistance), maxStep)
  return { step, arrived: distance - step <= stopDistance + 0.001 }
}

export function pointIsClear(point: Point, obstacles: readonly Obstacle[], clearance = 0) {
  return obstacles.every((box) =>
    point.x < box.minX - clearance || point.x > box.maxX + clearance || point.z < box.minZ - clearance || point.z > box.maxZ + clearance,
  )
}

export function segmentIsClear(start: Point, end: Point, obstacles: readonly Obstacle[], clearance = 0) {
  return obstacles.every((box) => {
    let enter = 0
    let exit = 1
    for (const [origin, delta, min, max] of [
      [start.x, end.x - start.x, box.minX - clearance, box.maxX + clearance],
      [start.z, end.z - start.z, box.minZ - clearance, box.maxZ + clearance],
    ]) {
      if (delta === 0) {
        if (origin < min || origin > max) return true
        continue
      }
      const a = (min - origin) / delta
      const b = (max - origin) / delta
      enter = Math.max(enter, Math.min(a, b))
      exit = Math.min(exit, Math.max(a, b))
      if (enter > exit) return true
    }
    return false
  })
}

export function nearestOpenCell(
  position: Point,
  bounds: GridBounds,
  cellSize: number,
  isOpen: (x: number, z: number) => boolean,
) {
  const centerX = Math.max(bounds.minX, Math.min(bounds.maxX, Math.round(position.x / cellSize)))
  const centerZ = Math.max(bounds.minZ, Math.min(bounds.maxZ, Math.round(position.z / cellSize)))
  const maxRadius = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ)
  let best: { x: number; z: number; distance: number } | undefined
  for (let radius = 0; radius <= maxRadius; radius++) {
    for (let x = Math.max(bounds.minX, centerX - radius); x <= Math.min(bounds.maxX, centerX + radius); x++) {
      for (let z = Math.max(bounds.minZ, centerZ - radius); z <= Math.min(bounds.maxZ, centerZ + radius); z++) {
        if (Math.max(Math.abs(x - centerX), Math.abs(z - centerZ)) !== radius || !isOpen(x, z)) continue
        const distance = Math.hypot(x * cellSize - position.x, z * cellSize - position.z)
        if (!best || distance < best.distance) best = { x, z, distance }
      }
    }
    if (best && best.distance <= (radius + 0.5) * cellSize) return best
  }
  return best
}

export function nearestOpenFootprint(
  position: Point,
  bounds: GridBounds,
  cellSize: number,
  radius: Point,
  occupied: readonly Point[],
) {
  return nearestOpenCell(position, bounds, cellSize, (x, z) =>
    x - radius.x >= bounds.minX && x + radius.x <= bounds.maxX
    && z - radius.z >= bounds.minZ && z + radius.z <= bounds.maxZ
    && !occupied.some((cell) => Math.abs(cell.x - x) <= radius.x && Math.abs(cell.z - z) <= radius.z),
  )
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advanceTowards, nativeSpawnPosition, nearestOpenCell, nearestOpenFootprint, pointInSector, pointIsClear, segmentIsClear } from '../src/game/navigation.ts'

const box = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 }

test('native spawn points can cover the map and nearby spawns stay within its bounds', () => {
  const bounds = { minX: -72, maxX: 72, minZ: -72, maxZ: 72 }
  assert.deepEqual(nativeSpawnPosition({ x: 0, z: 0 }, bounds, false, () => 0), { x: -72, z: -72 })
  const far = nativeSpawnPosition({ x: 0, z: 0 }, bounds, false, () => 0.999)
  assert.ok(far.x > 71 && far.z > 71)
  assert.deepEqual(nativeSpawnPosition({ x: 70, z: -70 }, bounds, true, () => 1), { x: 72, z: -61 })
})

test('forward sector includes its edges and excludes rear, side and out-of-range points', () => {
  const origin = { x: 0, z: 0 }
  const inRange = (target, facing = 0) => pointInSector(origin, target, facing, 12, Math.PI / 4)
  assert.equal(inRange({ x: 0, z: 12 }), true)
  assert.equal(inRange({ x: 6, z: 6 }), true)
  assert.equal(inRange({ x: -6, z: 6 }), true)
  assert.equal(inRange({ x: 6.01, z: 6 }), false)
  assert.equal(inRange({ x: 0, z: 12.01 }), false)
  assert.equal(inRange({ x: 0, z: -1 }), false)
  assert.equal(inRange({ x: 1, z: 0 }), false)
  assert.equal(inRange({ x: 1, z: 0 }, Math.PI / 2), true)
  assert.equal(inRange(origin), true)
})

test('pursuit reaches attack range in the same frame, even when the target moves away', () => {
  const stopDistance = 0.85
  const dt = 1 / 60
  let distance = 1.5
  let attackFrame = -1
  for (let frame = 0; frame < 60; frame++) {
    distance += 0.7 * dt
    const progress = advanceTowards(distance, stopDistance, 12 * dt)
    distance -= progress.step
    if (progress.arrived) {
      attackFrame = frame
      break
    }
  }
  assert.ok(attackFrame >= 0 && attackFrame < 10)
  assert.ok(distance <= stopDistance + 0.001)
})

test('pursuit does not attack before reaching range', () => {
  assert.equal(advanceTowards(2, 0.85, 0.2).arrived, false)
  assert.equal(advanceTowards(0.85, 0.85, 0).arrived, true)
})

test('points and paths cannot enter, cross, or graze an obstacle', () => {
  assert.equal(pointIsClear({ x: 0, z: 0 }, [box]), false)
  assert.equal(pointIsClear({ x: 1, z: 0 }, [box]), false)
  assert.equal(segmentIsClear({ x: -2, z: 0 }, { x: 2, z: 0 }, [box]), false)
  assert.equal(segmentIsClear({ x: -2, z: 1 }, { x: 2, z: 1 }, [box]), false)
  assert.equal(segmentIsClear({ x: 0, z: -2 }, { x: 0, z: 2 }, [box]), false)
  assert.equal(segmentIsClear({ x: 0, z: 0 }, { x: 2, z: 0 }, [box]), false)
  assert.equal(segmentIsClear({ x: 2, z: 2 }, { x: 2, z: 2 }, [box]), true)
  assert.equal(segmentIsClear({ x: -2, z: 2 }, { x: 2, z: 2 }, [box]), true)
  assert.equal(segmentIsClear({ x: -2, z: -2 }, { x: -1.5, z: -1.5 }, [box]), true)
})

test('larger natives maintain clearance from obstacles', () => {
  assert.equal(pointIsClear({ x: 1.5, z: 0 }, [box]), true)
  assert.equal(pointIsClear({ x: 1.5, z: 0 }, [box], 0.5), false)
  assert.equal(segmentIsClear({ x: -3, z: 1.5 }, { x: 3, z: 1.5 }, [box]), true)
  assert.equal(segmentIsClear({ x: -3, z: 1.5 }, { x: 3, z: 1.5 }, [box], 0.5), false)
})

test('nearest open cell skips obstacles and respects bounds', () => {
  const bounds = { minX: -2, maxX: 2, minZ: -2, maxZ: 2 }
  const nearest = nearestOpenCell({ x: 0.9, z: 0.1 }, bounds, 1, (x, z) => pointIsClear({ x, z }, [box]))
  assert.deepEqual(nearest && { x: nearest.x, z: nearest.z }, { x: 2, z: 0 })
  assert.equal(nearestOpenCell({ x: 0, z: 0 }, bounds, 1, () => false), undefined)
})

test('a relocated ship keeps its whole footprint clear and inside the map', () => {
  const bounds = { minX: -4, maxX: 4, minZ: -3, maxZ: 3 }
  const radius = { x: 2, z: 1 }
  const occupied = [{ x: 0, z: 0 }, { x: 0, z: 2 }]
  const cell = nearestOpenFootprint({ x: 0, z: 0 }, bounds, 1, radius, occupied)
  assert.ok(cell)
  assert.ok(cell.x - radius.x >= bounds.minX && cell.x + radius.x <= bounds.maxX)
  assert.ok(cell.z - radius.z >= bounds.minZ && cell.z + radius.z <= bounds.maxZ)
  assert.ok(occupied.every((other) => Math.abs(other.x - cell.x) > radius.x || Math.abs(other.z - cell.z) > radius.z))
  assert.equal(nearestOpenFootprint({ x: 0, z: 0 }, { minX: -1, maxX: 1, minZ: -1, maxZ: 1 }, 1, radius, []), undefined)
})

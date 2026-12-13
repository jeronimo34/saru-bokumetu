import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { Vector3 } from 'three'

test('satellite strike animates the beam, impact, and expanding shockwave', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { createSatelliteEffect } = await server.ssrLoadModule('/src/satelliteEffect.ts')
    const effect = createSatelliteEffect(new Vector3(4, 0.1, -3))
    const beam = effect.object.getObjectByName('satellite-beam-core')
    const ring = effect.object.getObjectByName('satellite-shockwave')
    const fireball = effect.object.getObjectByName('satellite-fireball')
    assert.deepEqual([effect.object.position.x, effect.object.position.z], [4, -3])
    assert.equal(beam.material.opacity, 0)
    assert.equal(ring.material.opacity, 0)
    effect.update(0.12)
    const initialRadius = ring.scale.x
    assert.ok(beam.material.opacity > 0.9)
    assert.ok(fireball.material.opacity > 0)
    effect.update(0.45)
    assert.ok(ring.scale.x > initialRadius)
    assert.ok(ring.material.opacity > 0)
    effect.update(effect.duration)
    assert.equal(beam.material.opacity, 0)
    assert.equal(ring.material.opacity, 0)
    assert.equal(fireball.material.opacity, 0)
    assert.equal(ring.scale.x, 8)
    const upgraded = createSatelliteEffect(new Vector3(), 12)
    upgraded.update(upgraded.duration)
    const upgradedRing = upgraded.object.getObjectByName('satellite-shockwave')
    assert.equal(upgradedRing.scale.x * upgradedRing.parent.scale.x, 12)
  } finally {
    await server.close()
  }
})

test('drone explosion expands to its attack radius and fades away', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { createExplosionEffect } = await server.ssrLoadModule('/src/explosionEffect.ts')
    const effect = createExplosionEffect(4, 'drone-explosion')
    const ring = effect.object.getObjectByName('drone-explosion-shockwave')
    const fireball = effect.object.getObjectByName('drone-explosion-fireball')
    assert.equal(ring.material.opacity, 0)
    effect.update(0)
    const initialRadius = ring.scale.x * effect.object.scale.x
    assert.ok(fireball.material.opacity > 0)
    effect.update(0.3)
    assert.ok(ring.scale.x * effect.object.scale.x > initialRadius)
    assert.ok(ring.material.opacity > 0)
    effect.update(effect.duration)
    assert.equal(ring.scale.x * effect.object.scale.x, 4)
    effect.object.traverse((child) => {
      if (child.isMesh) assert.equal(child.material.opacity, 0)
    })
  } finally {
    await server.close()
  }
})

test('explosion shake starts at impact, fades, and respects reduced motion', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { createCameraShake } = await server.ssrLoadModule('/src/explosionEffect.ts')
    const { SATELLITE_IMPACT_TIME } = await server.ssrLoadModule('/src/satelliteEffect.ts')
    const shake = createCameraShake()
    shake.trigger(0.011, SATELLITE_IMPACT_TIME)
    assert.deepEqual(shake.update(0.03, false), { x: 0, y: 0 })
    const impact = shake.update(0.04, false)
    assert.ok(Math.hypot(impact.x, impact.y) > 0)
    assert.deepEqual(shake.update(0.4, false), { x: 0, y: 0 })

    shake.trigger(0.006)
    assert.ok(Math.hypot(...Object.values(shake.update(0.01, false))) > 0)
    for (let i = 0; i < 10; i++) shake.trigger(0.011)
    const combined = shake.update(0.01, false)
    assert.ok(Math.abs(combined.x) <= 0.012 && Math.abs(combined.y) <= 0.012)
    assert.deepEqual(shake.update(0, true), { x: 0, y: 0 })
    assert.deepEqual(shake.update(0.01, false), { x: 0, y: 0 })
  } finally {
    await server.close()
  }
})

test('gunfire shake is weaker and shorter than a drone explosion', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { createCameraShake, GUN_SHAKE_STRENGTH, GUN_SHAKE_DURATION, DRONE_SHAKE_STRENGTH } = await server.ssrLoadModule('/src/explosionEffect.ts')
    const shot = createCameraShake()
    const blast = createCameraShake()
    shot.trigger(GUN_SHAKE_STRENGTH, 0, GUN_SHAKE_DURATION)
    blast.trigger(DRONE_SHAKE_STRENGTH)
    const shotOffset = shot.update(0.02, false)
    const blastOffset = blast.update(0.02, false)
    assert.ok(Math.hypot(shotOffset.x, shotOffset.y) > 0)
    assert.ok(Math.hypot(shotOffset.x, shotOffset.y) < Math.hypot(blastOffset.x, blastOffset.y))
    assert.deepEqual(shot.update(GUN_SHAKE_DURATION, false), { x: 0, y: 0 })
    assert.ok(Math.hypot(...Object.values(blast.update(GUN_SHAKE_DURATION, false))) > 0)
    shot.trigger(GUN_SHAKE_STRENGTH, 0, GUN_SHAKE_DURATION)
    assert.deepEqual(shot.update(0.02, true), { x: 0, y: 0 })
    assert.deepEqual(shot.update(0.02, false), { x: 0, y: 0 })
  } finally {
    await server.close()
  }
})

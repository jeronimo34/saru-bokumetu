import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createServer } from 'vite'

test('DPS uses recent damage and clears between debug sessions', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { createDamageMeter } = await server.ssrLoadModule('/src/game/damageMeter.ts')
    const meter = createDamageMeter()
    meter.hit(1000, 3, 10)
    meter.hit(1500, 2, 2)
    meter.hit(3000, 10, 10)
    assert.equal(meter.dps(3000), 1.5)
    assert.equal(meter.dps(11000), 1)
    assert.equal(meter.dps(13000), 0)
    meter.hit(13000, 4, 4)
    meter.clear()
    assert.equal(meter.dps(13000), 0)
  } finally {
    await server.close()
  }
})

test('skulls settle facing down, up and sideways without a rotation jump', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { nativeSkullRoll, updateNativeSkullRotation, SKULL_ROLL_PATTERNS, NATIVE_FALL_DURATION, NATIVE_DEATH_DURATION } = await server.ssrLoadModule('/src/game/nativeDeath.ts')
    const faces = SKULL_ROLL_PATTERNS.map((pattern) => {
      const quaternion = new Quaternion()
      let previous = quaternion.clone()
      for (let time = NATIVE_FALL_DURATION; time < NATIVE_DEATH_DURATION; time += 0.01) {
        updateNativeSkullRotation(quaternion, nativeSkullRoll(time, pattern), pattern, 0.25)
        assert.ok(quaternion.angleTo(previous) < 0.2)
        previous = quaternion.clone()
      }
      return new Vector3(0, 0, 1).applyQuaternion(quaternion)
    })

    assert.ok(faces[0].y < -0.99)
    assert.ok(faces[1].y > 0.99)
    assert.ok(faces[2].x > 0.99 && Math.abs(faces[2].y) < 0.01)
  } finally {
    await server.close()
  }
})

test('all resting skull orientations meet the ground using the actual model', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalProgressEvent = globalThis.ProgressEvent
  globalThis.ProgressEvent = class {
    constructor(type, options) { this.type = type; Object.assign(this, options) }
  }
  try {
    const { nativeSkullRoll, updateNativeSkullRotation, SKULL_ROLL_PATTERNS, NATIVE_DEATH_DURATION } = await server.ssrLoadModule('/src/game/nativeDeath.ts')
    const bytes = await readFile(new URL('../public/models/native-death.glb', import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
    const skull = scene.getObjectByName('Native_Skull_Rig')
    assert.ok(skull)
    for (const scale of [0.6, 1]) for (const pattern of SKULL_ROLL_PATTERNS) {
      const roll = nativeSkullRoll(NATIVE_DEATH_DURATION, pattern)
      skull.scale.setScalar(scale)
      skull.position.set(0, roll.groundHeight * scale, 0)
      updateNativeSkullRotation(skull.quaternion, roll, pattern, 0.34 * scale)
      skull.updateWorldMatrix(true, true)
      const minY = new Box3().setFromObject(skull, true).min.y
      assert.ok(Math.abs(minY) < 0.002, `${pattern.rest}: ${minY}`)
    }
  } finally {
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent
    else globalThis.ProgressEvent = originalProgressEvent
    await server.close()
  }
})

test('monkeys fall forward before skulls appear and three-headed monkeys leave three', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { nativeDeathPose, nativeSkullOffsets, NATIVE_FALL_DURATION, NATIVE_DEATH_DURATION } = await server.ssrLoadModule('/src/game/nativeDeath.ts')
    assert.equal(nativeDeathPose(0).angle, 0)
    assert.equal(nativeDeathPose(0).skullVisible, false)
    assert.equal(nativeDeathPose(NATIVE_FALL_DURATION).angle, Math.PI / 2)
    assert.equal(nativeDeathPose(NATIVE_FALL_DURATION).skullVisible, true)
    assert.equal(nativeDeathPose(NATIVE_DEATH_DURATION).finished, true)
    assert.deepEqual(nativeSkullOffsets('normal'), [0])
    assert.deepEqual(nativeSkullOffsets('muscle'), [0])
    assert.deepEqual(nativeSkullOffsets('three-head'), [-0.48, 0, 0.48])
  } finally {
    await server.close()
  }
})

test('skulls roll forward, left or right with bounded, settling motion', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { nativeSkullRoll, SKULL_ROLL_PATTERNS, NATIVE_FALL_DURATION, NATIVE_DEATH_DURATION } = await server.ssrLoadModule('/src/game/nativeDeath.ts')
    assert.equal(SKULL_ROLL_PATTERNS.length, 3)
    const paths = SKULL_ROLL_PATTERNS.map((pattern) => {
      const before = nativeSkullRoll(NATIVE_FALL_DURATION, pattern)
      const moving = nativeSkullRoll(NATIVE_FALL_DURATION + 0.3, pattern)
      const end = nativeSkullRoll(NATIVE_DEATH_DURATION, pattern)
      assert.equal(before.distance, 0)
      assert.equal(before.height, 0)
      assert.ok(moving.distance > 0 && end.distance > moving.distance)
      assert.ok(end.distance < pattern.distance)
      assert.ok(moving.height >= 0 && moving.height <= pattern.bounce)
      assert.ok(end.height < 0.001)
      return moving.directionX
    })
    assert.equal(paths[0], 0)
    assert.ok(paths[1] < 0 && paths[2] > 0)
  } finally {
    await server.close()
  }
})

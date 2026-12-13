import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createServer } from 'vite'

test('simplified walking samples distinct limb poses for every monkey model', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalProgressEvent = globalThis.ProgressEvent
  globalThis.ProgressEvent = class {
    constructor(type, options) { this.type = type; Object.assign(this, options) }
  }
  try {
    const { sampleNativeWalk } = await server.ssrLoadModule('/src/nativeWalk.ts')
    for (const file of ['native.glb', 'native-muscle.glb', 'native-three-head.glb']) {
      const buffer = await readFile(new URL(`../public/models/${file}`, import.meta.url))
      const gltf = await new GLTFLoader().parseAsync(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), '')
      const clip = gltf.animations.find((animation) => animation.name === 'Native_Walk')
      assert.ok(clip, file)
      const poses = sampleNativeWalk(gltf.scene, clip)
      const meshes = []
      gltf.scene.traverse((object) => { if (object.isMesh) meshes.push(object) })
      assert.equal(poses.length, meshes.length, file)
      const animated = poses.filter(Boolean)
      assert.ok(animated.length >= 5, file)
      assert.ok(animated.some(({ first, second }) => first.array.some((value, i) => Math.abs(value - second.array[i]) > 0.05)), file)
    }
  } finally {
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent
    else globalThis.ProgressEvent = originalProgressEvent
    await server.close()
  }
})

test('simplified gait moves only while walking and respects reduced motion', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { nativeWalkBlend } = await server.ssrLoadModule('/src/nativeWalk.ts')
    assert.equal(nativeWalkBlend(false, false, 1, 0, 1), -1)
    assert.equal(nativeWalkBlend(true, true, 1, 0, 1), -1)
    assert.equal(nativeWalkBlend(true, false, 0.25, 0, 1), 1)
    assert.equal(nativeWalkBlend(true, false, 0.75, 0, 1), 0)
    assert.equal(nativeWalkBlend(true, false, 0, Math.PI / 2, 1), 1)
  } finally {
    await server.close()
  }
})

test('gold native reuses the normal model and animations without recoloring the original', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalProgressEvent = globalThis.ProgressEvent
  globalThis.ProgressEvent = class {
    constructor(type, options) { this.type = type; Object.assign(this, options) }
  }
  try {
    const { createGoldNative } = await server.ssrLoadModule('/src/goldNative.ts')
    const { createToonGradient, setMaterialToon } = await server.ssrLoadModule('/src/toonMaterial.ts')
    const { sampleNativeWalk } = await server.ssrLoadModule('/src/nativeWalk.ts')
    const buffer = await readFile(new URL('../public/models/native.glb', import.meta.url))
    const gltf = await new GLTFLoader().parseAsync(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), '')
    setMaterialToon(gltf.scene, createToonGradient())
    const originalBody = gltf.scene.getObjectByName('New_Native_Monkey_Cranium')
    const originalEye = gltf.scene.getObjectByName('New_Native_Monkey_Eye_WhiteL')
    const bodyColor = originalBody.material.color.getHex()
    const gold = createGoldNative(gltf.scene)
    const goldBody = gold.getObjectByName(originalBody.name)
    const goldEye = gold.getObjectByName(originalEye.name)
    assert.notEqual(goldBody.geometry, originalBody.geometry)
    assert.notEqual(goldBody.material, originalBody.material)
    assert.equal(originalBody.material.color.getHex(), bodyColor)
    assert.equal(goldBody.material.color.getHex(), 0xe9aa16)
    assert.ok(goldBody.material.emissiveIntensity > 0)
    assert.equal(goldEye.material.emissive.getHex(), originalEye.material.emissive.getHex())
    assert.equal(goldEye.material.color.getHex(), originalEye.material.color.getHex())
    const walk = gltf.animations.find((clip) => clip.name === 'Native_Walk')
    assert.ok(sampleNativeWalk(gold, walk).filter(Boolean).length >= 5)
  } finally {
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent
    else globalThis.ProgressEvent = originalProgressEvent
    await server.close()
  }
})

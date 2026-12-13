import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { createServer } from 'vite'

test('alien eyes close into centered lines and reopen, including on clones', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalProgressEvent = globalThis.ProgressEvent
  globalThis.ProgressEvent = class {
    constructor(type, options) { this.type = type; Object.assign(this, options) }
  }
  try {
    const { createAlienBlink } = await server.ssrLoadModule('/src/alienBlink.ts')
    const bytes = await readFile(new URL('../public/models/alien.glb', import.meta.url))
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
    const original = gltf.animations.find((clip) => clip.name === 'Alien_Blink')
    assert.ok(original)
    const blink = createAlienBlink(gltf.scene, original)
    assert.equal(gltf.scene.getObjectByName('Alien_Lower_Lid0').visible, false)
    assert.equal(gltf.scene.getObjectByName('Alien_Lower_Lid1').visible, false)

    const mixer = new AnimationMixer(gltf.scene)
    mixer.clipAction(blink).play()
    const bounds = (name, time) => {
      mixer.setTime(time)
      gltf.scene.updateMatrixWorld(true)
      const eye = gltf.scene.getObjectByName(name)
      eye.skeleton.update()
      const box = new Box3()
      for (let i = 0; i < eye.geometry.getAttribute('position').count; i++) {
        box.expandByPoint(eye.getVertexPosition(i, new Vector3()))
      }
      return box
    }

    for (const name of ['Alien_Eye', 'Alien_Eye001']) {
      const open = bounds(name, 0)
      const closed = bounds(name, blink.duration * 0.8)
      const reopened = bounds(name, blink.duration * 0.9)
      assert.ok(closed.getSize(new Vector3()).y < open.getSize(new Vector3()).y * 0.1)
      assert.ok(Math.abs(closed.getCenter(new Vector3()).y - open.getCenter(new Vector3()).y) < 0.001)
      assert.ok(Math.abs(closed.getSize(new Vector3()).x - open.getSize(new Vector3()).x) < 0.001)
      assert.ok(Math.abs(reopened.getSize(new Vector3()).y - open.getSize(new Vector3()).y) < 0.001)
    }

    const cloned = clone(gltf.scene)
    const cloneMixer = new AnimationMixer(cloned)
    const cloneBlink = cloneMixer.clipAction(blink).play()
    cloneMixer.setTime(blink.duration * 0.8)
    assert.equal(cloned.getObjectByName('Alien_Eye').morphTargetInfluences[0], 1)
    assert.equal(gltf.scene.getObjectByName('Alien_Eye').morphTargetInfluences[0], 0)
    cloneBlink.stop()
    assert.equal(cloned.getObjectByName('Alien_Eye').morphTargetInfluences[0], 0)
  } finally {
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent
    else globalThis.ProgressEvent = originalProgressEvent
    await server.close()
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createServer } from 'vite'

test('equipped knife stays enlarged and follows the hand during idle, walk and attack', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalProgressEvent = globalThis.ProgressEvent
  globalThis.ProgressEvent = class {
    constructor(type, options) { this.type = type; Object.assign(this, options) }
  }
  try {
    const { prepareAlienKnife } = await server.ssrLoadModule('/src/alienKnife.ts')
    const bytes = await readFile(new URL('../public/models/alien.glb', import.meta.url))
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
    const knife = gltf.scene.getObjectByName('Alien_Knife')
    const bone = gltf.scene.getObjectByName('Knife')
    assert.ok(knife && bone)
    const bounds = () => {
      gltf.scene.updateMatrixWorld(true)
      knife.skeleton.update()
      const box = new Box3()
      for (let i = 0; i < knife.geometry.getAttribute('position').count; i++) {
        box.expandByPoint(knife.getVertexPosition(i, new Vector3()))
      }
      return box
    }
    const originalSize = bounds().getSize(new Vector3()).length()
    const clips = prepareAlienKnife(gltf.scene, knife, gltf.animations)
    const mixer = new AnimationMixer(gltf.scene)
    for (const name of ['Alien_Idle', 'Alien_Walk', 'Alien_Attack_Knife']) {
      const clip = clips.find((item) => item.name === name)
      assert.ok(clip)
      const action = mixer.clipAction(clip).play()
      for (const time of [0, clip.duration / 2]) {
        mixer.setTime(time)
        assert.ok(bounds().getSize(new Vector3()).length() > originalSize * 1.7, name)
        assert.ok(bone.parent.name === 'ArmR')
      }
      action.stop()
    }
  } finally {
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent
    else globalThis.ProgressEvent = originalProgressEvent
    await server.close()
  }
})

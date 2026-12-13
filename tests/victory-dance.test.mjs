import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { AnimationMixer, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

test('Blender victory dance circles the upright head clockwise and sways the body', async () => {
  const originalProgressEvent = globalThis.ProgressEvent
  globalThis.ProgressEvent = class {
    constructor(type, options) { this.type = type; Object.assign(this, options) }
  }
  try {
    const bytes = await readFile(new URL('../public/models/native-victory-dance.glb', import.meta.url))
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
    const clip = gltf.animations.find((animation) => animation.name === 'Native_Dance')
    const head = gltf.scene.getObjectByName('New_Native_Monkey_Head_Rig')
    const body = gltf.scene.getObjectByName('Body')
    assert.ok(clip && head && body)
    const mixer = new AnimationMixer(gltf.scene)
    mixer.clipAction(clip).play()
    const positions = []
    for (let frame = 0; frame <= 48; frame++) {
      mixer.setTime(frame / 24)
      const direction = new Vector3(0, 0, 1).applyQuaternion(head.quaternion)
      assert.ok(direction.distanceTo(new Vector3(0, 0, 1)) < 0.001)
      assert.ok(new Vector3(0, 1, 0).applyQuaternion(head.quaternion).y > 0.99)
      positions.push(head.position.clone())
    }
    assert.ok(positions[0].y > positions[12].y && positions[12].x > positions[0].x + 0.2)
    assert.ok(positions[24].y < positions[12].y - 0.2 && positions[36].x < positions[24].x - 0.2)
    assert.ok(positions[48].y > positions[36].y + 0.2)
    mixer.setTime(0.5)
    const left = body.quaternion.z
    mixer.setTime(1.5)
    const right = body.quaternion.z
    assert.ok(left * right < 0 && Math.abs(left) > 0.05 && Math.abs(right) > 0.05)
    mixer.setTime(0)
    const start = head.quaternion.clone()
    const startPosition = head.position.clone()
    mixer.setTime(clip.duration - 0.001)
    assert.ok(start.angleTo(head.quaternion) < 0.05)
    assert.ok(startPosition.distanceTo(head.position) < 0.02)
  } finally {
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent
    else globalThis.ProgressEvent = originalProgressEvent
  }
})

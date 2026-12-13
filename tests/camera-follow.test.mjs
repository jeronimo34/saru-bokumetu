import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { updateCameraFollow } from '../src/game/cameraFollow.ts'

function follow(frames, reducedMotion = false) {
  const camera = new Vector3(10, 20, 30)
  const target = new Vector3()
  const followed = new Vector3()
  const player = new Vector3(12, 0, 0)
  const delta = new Vector3()
  for (const frameTime of frames) {
    updateCameraFollow(camera, target, followed, player, delta, frameTime, reducedMotion)
  }
  return { camera, target, followed, player }
}

test('camera follows smoothly and catches up without changing its viewing offset', () => {
  const result = follow([0.1])
  assert.ok(result.target.x > 0 && result.target.x < result.player.x)
  assert.deepEqual(result.camera.clone().sub(result.target).toArray(), [10, 20, 30])
  assert.ok(result.followed.equals(result.target))
  const settled = follow(Array(120).fill(1 / 60))
  assert.ok(settled.player.distanceTo(settled.followed) < 0.001)
})

test('following is independent of frame rate and respects reduced motion', () => {
  const sixtyFps = follow(Array(60).fill(1 / 60))
  const thirtyFps = follow(Array(30).fill(1 / 30))
  assert.ok(sixtyFps.followed.distanceTo(thirtyFps.followed) < 1e-10)
  const instant = follow([1 / 60], true)
  assert.ok(instant.followed.equals(instant.player))
})

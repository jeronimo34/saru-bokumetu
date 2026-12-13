import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Object3D } from 'three'
import { createServer } from 'vite'

test('victory skulls fall, cross and move diagonally without approaching the camera', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { updateVictorySkullTransform } = await server.ssrLoadModule('/src/victorySkulls.ts')
    const skull = new Object3D()
    const at = (index, phase) => {
      const speed = (0.055 + index % 3 * 0.008) * 1.8
      const start = index * 0.173 % 1
      const elapsed = ((phase - start + 1) % 1) / speed
      updateVictorySkullTransform(skull, index, elapsed, 10, 7)
      return { position: skull.position.clone(), scale: skull.scale.x }
    }

    assert.ok(at(0, 0.2).position.y > at(0, 0.8).position.y)
    assert.ok(at(2, 0.2).position.x > at(2, 0.8).position.x)
    assert.ok(at(6, 0.2).position.x < at(6, 0.8).position.x)
    const diagonalRight = at(3, 0.2).position
    const diagonalRightEnd = at(3, 0.8).position
    const diagonalLeft = at(7, 0.2).position
    const diagonalLeftEnd = at(7, 0.8).position
    assert.ok(diagonalRight.x > diagonalRightEnd.x && diagonalRight.y > diagonalRightEnd.y)
    assert.ok(diagonalLeft.x < diagonalLeftEnd.x && diagonalLeft.y > diagonalLeftEnd.y)
    assert.ok(at(2, 0.001).position.x > 5)
    assert.ok(at(2, 0.999).position.x < -5)
    for (let index = 0; index < 128; index++) {
      const start = at(index, 0.2)
      const end = at(index, 0.8)
      assert.equal(start.position.z, end.position.z)
      assert.equal(start.scale, end.scale)
    }
    updateVictorySkullTransform(skull, 0, 0, 10, 7)
    const initialY = skull.position.y
    updateVictorySkullTransform(skull, 0, 1, 10, 7)
    assert.ok(initialY - skull.position.y > 0.055 * 8.2 * 1.5)
  } finally {
    await server.close()
  }
})

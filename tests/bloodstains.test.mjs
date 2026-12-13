import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { Vector3 } from 'three'

test('ground marks fade in bounded tiles, including across tile boundaries', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const previousDocument = globalThis.document
  const contexts = []
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas')
      const context = {
        fills: 0,
        starts: [],
        save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
        beginPath() {}, moveTo(...point) { this.starts.push(point) }, bezierCurveTo() {}, ellipse() {}, arc() {},
        createRadialGradient() { return { addColorStop() {} } },
        fill() { this.fills++ },
      }
      contexts.push(context)
      return { getContext: () => context }
    },
  }
  try {
    const { createBloodstains } = await server.ssrLoadModule('/src/bloodstains.ts')
    let time = 0
    const stains = createBloodstains(80, () => time)
    assert.equal(stains.object.children.length, 0)
    for (let i = 0; i < 300; i++) stains.add(new Vector3(-35, 0, -35), 1, 0)
    assert.equal(stains.object.children.length, 1)
    assert.equal(contexts[0].fills, 1200)
    const firstTexture = stains.object.children[0].material.map
    const version = firstTexture.version
    stains.add(new Vector3(0, 0, 0), 1, 0)
    assert.equal(stains.object.children.length, 5)
    assert.equal(contexts[0].fills, 1200)
    assert.equal(firstTexture.version, version)
    assert.deepEqual(contexts.slice(1).map((context) => context.fills), [4, 4, 4, 4])
    const versions = stains.object.children.slice(1).map((mesh) => mesh.material.map.version)
    stains.addScorch(new Vector3(0, 0, 0), 2)
    assert.equal(stains.object.children.length, 5)
    assert.equal(firstTexture.version, version)
    assert.deepEqual(contexts.slice(1).map((context) => context.fills), [5, 5, 5, 5])
    stains.object.children.slice(1).forEach((mesh, i) => assert.ok(mesh.material.map.version > versions[i]))
    time = 45
    stains.update()
    assert.ok(stains.object.children.every((mesh) => mesh.material.opacity === 1))
    time = 55
    stains.add(new Vector3(-32, 0, -32), 1, 0)
    stains.update()
    assert.equal(stains.object.children.length, 6)
    assert.ok(Math.abs(stains.object.children[0].material.opacity - 5 / 9) < 1e-10)
    assert.equal(stains.object.children[5].material.opacity, 1)
    time = 59
    stains.addScorch(new Vector3(-32, 0, -32), 1)
    stains.update()
    assert.equal(stains.object.children.length, 6)
    assert.ok(stains.object.children[0].material.opacity > 0)
    assert.ok(stains.object.children[0].material.opacity < 0.15)
    time = 60
    let disposed = false
    firstTexture.addEventListener('dispose', () => { disposed = true })
    stains.update()
    assert.equal(stains.object.children.length, 1)
    assert.equal(disposed, true)
    assert.equal(stains.object.children[0].material.opacity, 1)
    time = 114
    stains.update()
    assert.equal(stains.object.children.length, 1)
    time = 115
    stains.update()
    assert.equal(stains.object.children.length, 0)
    stains.dispose()

    let random = 0
    const firstNewContext = contexts.length
    const variants = createBloodstains(80, () => 0, () => random)
    for (const value of [0, 0.4, 0.8]) {
      random = value
      variants.add(new Vector3(0, 0, 0), 1, 0)
    }
    const starts = contexts.slice(firstNewContext).map((context) => context.starts)
    assert.equal(starts.length, 4)
    assert.equal(new Set(starts[0].map((point) => point.join(','))).size, 3)
    for (const tile of starts) assert.deepEqual(tile, starts[0])
    variants.dispose()
  } finally {
    if (previousDocument === undefined) delete globalThis.document
    else globalThis.document = previousDocument
    await server.close()
  }
})

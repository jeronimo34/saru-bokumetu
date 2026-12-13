import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, MeshToonMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createServer } from 'vite'

test('toon conversion preserves color and leaves transparent and unlit materials alone', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { createToonGradient, setMaterialToon } = await server.ssrLoadModule('/src/toonMaterial.ts')
    const gradient = createToonGradient()
    const standard = new MeshStandardMaterial({ color: 0x7ad29f, side: DoubleSide })
    const transparent = new MeshStandardMaterial({ transparent: true, opacity: 0.5 })
    const unlit = new MeshBasicMaterial()
    const mesh = new Mesh(new BoxGeometry(), [standard, transparent, unlit])
    const group = new Group()
    group.add(mesh)
    setMaterialToon(group, gradient)
    assert.ok(mesh.material[0] instanceof MeshToonMaterial)
    assert.equal(mesh.material[0].color.getHex(), standard.color.getHex())
    assert.equal(mesh.material[0].side, DoubleSide)
    assert.equal(mesh.material[0].gradientMap, gradient)
    assert.equal(mesh.material[1], transparent)
    assert.equal(mesh.material[2], unlit)
    mesh.geometry.dispose()
    for (const material of mesh.material) material.dispose()
    gradient.dispose()
  } finally {
    await server.close()
  }
})

test('alien body and feet match the skin after toon conversion', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalProgressEvent = globalThis.ProgressEvent
  globalThis.ProgressEvent = class {
    constructor(type, options) { this.type = type; Object.assign(this, options) }
  }
  try {
    const { createToonGradient, setMaterialToon } = await server.ssrLoadModule('/src/toonMaterial.ts')
    const bytes = await readFile(new URL('../public/models/alien.glb', import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
    const head = scene.getObjectByName('Alien_Head')
    const skin = head.material.color.clone()
    const gradient = createToonGradient()
    setMaterialToon(scene, gradient)
    for (const name of ['Alien_Body', 'Alien_Foot', 'Alien_Foot001']) {
      const color = scene.getObjectByName(name).material.color
      assert.ok(color.equals(skin), name)
    }
    assert.ok(head.material.color.equals(skin))
    gradient.dispose()
  } finally {
    if (originalProgressEvent === undefined) delete globalThis.ProgressEvent
    else globalThis.ProgressEvent = originalProgressEvent
    await server.close()
  }
})

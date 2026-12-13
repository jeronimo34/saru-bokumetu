import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('zombies pursue, infect on contact, and decay without further attacks', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { advanceZombie, ZOMBIE_LIFETIME } = await server.ssrLoadModule('/src/game/zombies.ts')
    const zombie = { position: { x: 0, z: 0 }, lifetime: ZOMBIE_LIFETIME, remaining: ZOMBIE_LIFETIME, cooldown: 0, phase: 0 }
    const target = { x: 2, z: 0 }
    const clear = () => true
    const approach = advanceZombie(zombie, target, 0.5, clear)
    assert.equal(approach.moving, true)
    assert.equal(approach.attack, false)
    assert.ok(zombie.position.x > 0)
    let infected = false
    for (let i = 0; i < 20 && !infected; i++) infected = advanceZombie(zombie, target, 0.1, clear).attack
    assert.equal(infected, true)
    assert.equal(advanceZombie(zombie, target, 0.5, clear).attack, false)
    assert.equal(advanceZombie(zombie, target, 0.7, clear).attack, true)
    const result = advanceZombie(zombie, target, ZOMBIE_LIFETIME, clear)
    assert.equal(result.expired, true)
    assert.equal(result.attack, false)
  } finally {
    await server.close()
  }
})

test('zombies do not move or attack through blocked paths and decay without targets', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { advanceZombie } = await server.ssrLoadModule('/src/game/zombies.ts')
    const zombie = { position: { x: 0, z: 0 }, lifetime: 1, remaining: 1, cooldown: 0, phase: 0 }
    const blocked = () => false
    assert.deepEqual(advanceZombie(zombie, { x: 2, z: 0 }, 0.5, blocked), { expired: false, attack: false, moving: false, angle: Math.PI / 2 })
    assert.deepEqual(zombie.position, { x: 0, z: 0 })
    assert.equal(advanceZombie(zombie, undefined, 0.5, blocked).expired, true)
  } finally {
    await server.close()
  }
})

test('individual zombies weave differently while still reaching their target', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { advanceZombie, ZOMBIE_LIFETIME } = await server.ssrLoadModule('/src/game/zombies.ts')
    const makeZombie = (phase) => ({ position: { x: 0, z: 0 }, lifetime: ZOMBIE_LIFETIME, remaining: ZOMBIE_LIFETIME, cooldown: 0, phase })
    const first = makeZombie(0)
    const second = makeZombie(Math.PI)
    const target = { x: 0, z: 5 }
    const clear = () => true
    advanceZombie(first, target, 0.25, clear)
    advanceZombie(second, target, 0.25, clear)
    assert.ok(first.position.x > 0)
    assert.ok(second.position.x < 0)
    let infected = false
    for (let i = 0; i < 80 && !infected; i++) infected = advanceZombie(first, target, 0.1, clear).attack
    assert.equal(infected, true)
    const reduced = makeZombie(0)
    advanceZombie(reduced, target, 0.25, clear, true)
    assert.equal(reduced.position.x, 0)
  } finally {
    await server.close()
  }
})

test('zombie facing remains stable for overlapping targets and turns smoothly', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { turnZombie } = await server.ssrLoadModule('/src/game/zombies.ts')
    let angle = 0
    for (let i = 0; i < 10; i++) angle = turnZombie(angle, i % 2 ? Math.PI / 2 : -Math.PI / 2, 0.01, 1 / 60)
    assert.equal(angle, 0)
    assert.ok(Math.abs(turnZombie(0, Math.PI, 1, 1 / 60)) <= 0.051)
    assert.ok(turnZombie(Math.PI - 0.01, -Math.PI + 0.01, 1, 1 / 60) > Math.PI - 0.01)
  } finally {
    await server.close()
  }
})

test('zombies choose a consistent detour instead of oscillating along obstacles', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { advanceZombie } = await server.ssrLoadModule('/src/game/zombies.ts')
    const { segmentIsClear } = await server.ssrLoadModule('/src/game/navigation.ts')
    const obstacles = [{ minX: -1, maxX: 1, minZ: 2, maxZ: 3 }]
    const zombie = { position: { x: 0, z: 0 }, lifetime: 5, remaining: 5, cooldown: 10, phase: 0 }
    const target = { x: 0, z: 5 }
    let previous = 0
    let reversals = 0
    for (let i = 0; i < 270; i++) {
      const start = { ...zombie.position }
      const result = advanceZombie(zombie, target, 1 / 60, (a, b) => segmentIsClear(a, b, obstacles))
      assert.equal(segmentIsClear(start, zombie.position, obstacles), true)
      if (!result.moving) continue
      const side = Math.sign(zombie.position.x - start.x)
      if (previous && side !== previous) reversals++
      previous = side
    }
    assert.ok(zombie.position.z > 3, 'zombie should get past the obstacle')
    assert.ok(reversals <= 10, `excessive steering reversals: ${reversals}`)
  } finally {
    await server.close()
  }
})

test('zombies expire after five seconds, then fall forward before disappearing', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { advanceZombie, zombieFallPose, ZOMBIE_LIFETIME } = await server.ssrLoadModule('/src/game/zombies.ts')
    const zombie = { position: { x: 0, z: 0 }, lifetime: ZOMBIE_LIFETIME, remaining: ZOMBIE_LIFETIME, cooldown: 0, phase: 0 }
    assert.equal(advanceZombie(zombie, undefined, 4.99, () => true).expired, false)
    assert.equal(advanceZombie(zombie, undefined, 0.02, () => true).expired, true)
    assert.equal(zombieFallPose(0).angle, 0)
    const halfway = zombieFallPose(0.275)
    assert.ok(halfway.angle > 0 && halfway.angle < Math.PI / 2)
    assert.equal(halfway.finished, false)
    assert.equal(zombieFallPose(0.55).angle, Math.PI / 2)
    assert.equal(zombieFallPose(0.79).finished, false)
    assert.equal(zombieFallPose(0.8).finished, true)
  } finally {
    await server.close()
  }
})

test('individual zombie lifetimes vary without changing their initial movement', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { advanceZombie, zombieLifetime } = await server.ssrLoadModule('/src/game/zombies.ts')
    const makeZombie = (roll) => {
      const lifetime = zombieLifetime(roll)
      return { position: { x: 0, z: 0 }, lifetime, remaining: lifetime, cooldown: 0, phase: 0 }
    }
    const short = makeZombie(0)
    const long = makeZombie(1)
    assert.equal(short.lifetime, 4.5)
    assert.equal(long.lifetime, 5.5)
    const target = { x: 0, z: 5 }
    advanceZombie(short, target, 0.1, () => true)
    advanceZombie(long, target, 0.1, () => true)
    assert.deepEqual(short.position, long.position)
    assert.equal(advanceZombie(short, undefined, 4.4, () => true).expired, true)
    assert.equal(advanceZombie(long, undefined, 4.4, () => true).expired, false)
    assert.equal(advanceZombie(long, undefined, 1, () => true).expired, true)
  } finally {
    await server.close()
  }
})

test('a bite reanimates exactly the lower half of random outcomes', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { zombieBiteReanimates } = await server.ssrLoadModule('/src/game/zombies.ts')
    assert.equal(zombieBiteReanimates(0), true)
    assert.equal(zombieBiteReanimates(0.499999), true)
    assert.equal(zombieBiteReanimates(0.5), false)
    assert.equal(zombieBiteReanimates(0.999999), false)
  } finally {
    await server.close()
  }
})

test('bites damage durable natives and roll for reanimation only on death', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { zombieBite } = await server.ssrLoadModule('/src/game/zombies.ts')
    const { NATIVE_KINDS } = await server.ssrLoadModule('/src/game/nativeKinds.ts')
    for (const kind of ['muscle', 'three-head']) {
      let health = NATIVE_KINDS[kind].health
      let rolls = 0
      const random = () => { rolls++; return 0.49 }
      while (health > 3) {
        const bite = zombieBite(health, random)
        health -= bite.damage
        assert.equal(bite.reanimate, false)
        assert.equal(rolls, 0)
      }
      const lethal = zombieBite(health, random)
      assert.equal(lethal.reanimate, true)
      assert.equal(rolls, 1)
    }
    assert.equal(zombieBite(3, () => 0.5).reanimate, false)
    assert.equal(zombieBite(2, () => 0.49).reanimate, true)
  } finally {
    await server.close()
  }
})

test('gold natives never reanimate, including after a lethal zombie bite', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { shouldReanimate, zombieBite } = await server.ssrLoadModule('/src/game/zombies.ts')
    const { NATIVE_KINDS } = await server.ssrLoadModule('/src/game/nativeKinds.ts')
    assert.equal(shouldReanimate('gold', true, true), false)
    let health = NATIVE_KINDS.gold.health
    while (health > 0) {
      const bite = zombieBite(health, () => 0)
      health -= bite.damage
      assert.equal(shouldReanimate('gold', true, bite.reanimate), false)
    }
    assert.equal(shouldReanimate('normal', true, true), true)
    assert.equal(shouldReanimate('normal', true, false), false)
    assert.equal(shouldReanimate('normal', false, true), false)
  } finally {
    await server.close()
  }
})

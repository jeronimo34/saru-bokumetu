import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('story state persists for new games and existing saves skip the introduction', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let raw
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => raw, setItem: (_key, value) => { raw = value } },
  })
  try {
    const { initialState, reducer, loadState, saveState } = await server.ssrLoadModule('/src/game/engine.ts')
    const fresh = loadState()
    assert.equal(fresh.storySeen, false)
    saveState(fresh)
    assert.equal(loadState().storySeen, false)
    const started = reducer(fresh, { type: 'startGame' })
    saveState(started)
    assert.equal(loadState().storySeen, true)
    assert.equal(reducer(started, { type: 'reset' }).storySeen, false)
    const old = initialState()
    delete old.storySeen
    old.population = 42
    raw = JSON.stringify(old)
    assert.equal(loadState().storySeen, true)
    assert.equal(loadState().population, 42)
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else delete globalThis.localStorage
    await server.close()
  }
})

test('loading a save updates old creature names without losing progress', async () => {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  })

  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    const { initialState, loadState } = await server.ssrLoadModule('/src/game/engine.ts')
    const saved = initialState()
    saved.population = 42
    saved.log = [
      { t: 1, msg: '現生類を確認。' },
      { t: 2, msg: '原生類を確認。' },
      { t: 3, msg: '原生生物を確認。' },
      { t: 4, msg: '通信を開始。' },
      { t: 5, msg: '現地生物を確認。' },
    ]
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: () => JSON.stringify(saved) },
    })
    const loaded = loadState()
    assert.equal(loaded.population, 42)
    assert.deepEqual(loaded.log, [
      { t: 1, msg: '現地生物を確認。' },
      { t: 2, msg: '現地生物を確認。' },
      { t: 3, msg: '現地生物を確認。' },
      { t: 4, msg: '通信を開始。' },
      { t: 5, msg: '現地生物を確認。' },
    ])
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else delete globalThis.localStorage
    await server.close()
  }
})

test('an unlocked legacy bioweapon remains unlocked as infection', async () => {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  })

  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    const { initialState, loadState } = await server.ssrLoadModule('/src/game/engine.ts')
    const { UPGRADES } = await server.ssrLoadModule('/src/game/data.ts')
    const saved = initialState()
    saved.upgrades.bioweapon = true
    saved.upgrades.satellite = true
    saved.upgrades.clone = true
    delete saved.upgradeLevels
    saved.population = 42
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: () => JSON.stringify(saved) },
    })
    const loaded = loadState()
    assert.equal(loaded.upgrades.bioweapon, true)
    assert.equal(loaded.upgrades.satellite, true)
    assert.deepEqual(loaded.upgradeLevels, {})
    assert.equal((await server.ssrLoadModule('/src/game/engine.ts')).getUpgradeLevel(loaded, 'clone'), 1)
    assert.equal(loaded.population, 42)
    assert.equal(UPGRADES.bioweapon.name, '感染')
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else delete globalThis.localStorage
    await server.close()
  }
})

test('old map positions move inside the smaller map without losing progress', async () => {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  })
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let raw
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => raw, setItem: (_key, value) => { raw = value } },
  })
  try {
    const { initialState, reducer, loadState, saveState, WORLD_GRID } = await server.ssrLoadModule('/src/game/engine.ts')
    const saved = initialState()
    saved.population = 42
    saved.biomass = 123
    saved.upgrades.clone = true
    saved.upgradeLevels.clone = 2
    for (const [position, expected] of [
      [{ x: 48, z: -48 }, { x: 40, z: -40 }],
      [{ x: -48, z: 48 }, { x: -40, z: 40 }],
      [{ x: 39, z: -40 }, { x: 39, z: -40 }],
    ]) {
      saved.world.player = position
      raw = JSON.stringify(saved)
      const loaded = loadState()
      assert.deepEqual(loaded.world.player, expected)
      assert.equal(loaded.population, 42)
      assert.equal(loaded.biomass, 123)
      assert.equal(loaded.upgradeLevels.clone, 2)
      saveState(loaded)
      assert.deepEqual(loadState().world.player, expected)
    }
    assert.deepEqual(
      reducer(initialState(), { type: 'movePlayer', dx: 100, dz: -100 }).world.player,
      { x: WORLD_GRID.maxX, z: WORLD_GRID.minZ },
    )
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else delete globalThis.localStorage
    await server.close()
  }
})

test('upgrade levels survive save and load', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let saved
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => saved, setItem: (_key, value) => { saved = value } },
  })

  try {
    const { initialState, reducer, saveState, loadState, getUpgradeLevel } = await server.ssrLoadModule('/src/game/engine.ts')
    let state = reducer(initialState(), { type: 'setDebugMode', enabled: true })
    for (let i = 0; i < 3; i++) state = reducer(state, { type: 'upgrade', id: 'clone' })
    for (let i = 0; i < 2; i++) state = reducer(state, { type: 'upgrade', id: 'satellite' })
    saveState(state)
    const loaded = loadState()
    assert.equal(getUpgradeLevel(loaded, 'clone'), 3)
    assert.equal(getUpgradeLevel(loaded, 'satellite'), 2)
    assert.equal(loaded.debugMode, false)
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else delete globalThis.localStorage
    await server.close()
  }
})

test('auto pursuit settings survive saves and older saves default to on', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  })
  try {
    const { initialState, reducer, saveState, loadState } = await server.ssrLoadModule('/src/game/engine.ts')
    let state = initialState()
    assert.equal(state.autoAttackEnabled, true)
    assert.equal(reducer(state, { type: 'setAutoAttack', enabled: false }), state)
    state.upgrades.autoAttack = true
    state = reducer(state, { type: 'setAutoAttack', enabled: false })
    saveState(state)
    assert.equal(loadState().autoAttackEnabled, false)
    state = reducer(loadState(), { type: 'setAutoAttack', enabled: true })
    saveState(state)
    assert.equal(loadState().autoAttackEnabled, true)

    for (const version of [2, 3]) {
      const old = { ...state, version, population: 42 }
      delete old.autoAttackEnabled
      storage.clear()
      storage.set(`alien-incremental-save-v${version}`, JSON.stringify(old))
      const loaded = loadState()
      assert.equal(loaded.autoAttackEnabled, true)
      assert.equal(loaded.upgrades.autoAttack, true)
      assert.equal(loaded.population, 42)
    }

    const originalError = console.error
    const errors = []
    console.error = (...args) => errors.push(args)
    try {
      storage.set('alien-incremental-save-v3', JSON.stringify({ ...state, autoAttackEnabled: 'false' }))
      assert.deepEqual(loadState(), initialState())
      assert.equal(errors.length, 1)
    } finally {
      console.error = originalError
    }
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else delete globalThis.localStorage
    await server.close()
  }
})

test('wide-area fractional progress survives saves and is initialized for older saves', async () => {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  })

  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let saved
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => saved, setItem: (_key, value) => { saved = value } },
  })
  try {
    const { initialState, reducer, saveState, loadState, getWideAreaRate } = await server.ssrLoadModule('/src/game/engine.ts')
    let state = initialState()
    state.upgrades.meleeDrone = true
    const dt = 0.7 / getWideAreaRate(state)
    state = reducer(state, { type: 'tick', dt })
    saveState(state)
    state = reducer(loadState(), { type: 'tick', dt })
    assert.equal(state.totalKills, 1)
    const legacy = JSON.parse(saved)
    delete legacy.wideAreaRemainder
    saved = JSON.stringify(legacy)
    assert.equal(loadState().wideAreaRemainder, 0)
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else delete globalThis.localStorage
    await server.close()
  }
})

test('twenty-level banana saves migrate once without reducing spawn effects', async () => {
  const server = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  })
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  })
  try {
    const { initialState, loadState, saveState, clearSave } = await server.ssrLoadModule('/src/game/engine.ts')
    const { nativeSpawnLimit, nativeSpawnInterval } = await server.ssrLoadModule('/src/game/data.ts')
    for (const oldCount of [0, 1, 2, 9, 10, 19, 20]) {
      const old = { ...initialState(), version: 2, bananas: oldCount, population: 12345, biomass: 67890 }
      storage.delete('alien-incremental-save-v3')
      storage.set('alien-incremental-save-v2', JSON.stringify(old))
      const loaded = loadState()
      assert.equal(loaded.bananas, Math.ceil(oldCount / 2))
      assert.equal(loaded.version, 3)
      assert.equal(loaded.population, old.population)
      assert.equal(loaded.biomass, old.biomass)
      assert.ok(nativeSpawnLimit(loaded.bananas) >= Math.round(8 + oldCount * 9992 / 20))
      assert.ok(nativeSpawnInterval(loaded.bananas) <= 0.9 ** oldCount)
      saveState(loaded)
      assert.equal(loadState().bananas, loaded.bananas)
    }
    clearSave()
    assert.equal(storage.has('alien-incremental-save-v2'), false)
    assert.equal(storage.has('alien-incremental-save-v3'), false)
    assert.deepEqual(loadState(), initialState())
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage)
    else delete globalThis.localStorage
    await server.close()
  }
})

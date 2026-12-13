import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('biomass upgrades unlock in order and automatically replace weapons', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer } = await server.ssrLoadModule('/src/game/engine.ts')
    const { currentWeapon, UPGRADES } = await server.ssrLoadModule('/src/game/data.ts')
    let s = initialState()
    s.biomass = UPGRADES.knife.cost + UPGRADES.ak5.cost
    assert.equal(reducer(s, { type: 'upgrade', id: 'ak5' }), s)
    s = reducer(s, { type: 'upgrade', id: 'knife' })
    assert.equal(currentWeapon(s.upgrades), 'knife')
    s = reducer(s, { type: 'upgrade', id: 'ak5' })
    assert.equal(currentWeapon(s.upgrades), 'ak5')
    assert.equal(s.biomass, 0)
    assert.equal(reducer(s, { type: 'upgrade', id: 'autoAttack' }), s)
    s = reducer(s, { type: 'defeat', source: 'player' })
    assert.equal(s.biomass, 1)
    assert.equal(s.population, initialState().population - 1)
    assert.deepEqual(reducer(s, { type: 'reset' }), initialState())
  } finally {
    await server.close()
  }
})

test('debug mode waives biomass and upgrade order without unlocking prerequisites', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer } = await server.ssrLoadModule('/src/game/engine.ts')
    const { UPGRADES } = await server.ssrLoadModule('/src/game/data.ts')
    let s = initialState()
    assert.equal(reducer(s, { type: 'upgrade', id: 'knife' }), s)
    s = reducer(s, { type: 'setDebugMode', enabled: true })
    s.biomass = 7
    s = reducer(s, { type: 'upgrade', id: 'satellite' })
    assert.equal(s.biomass, 7)
    assert.equal(s.upgrades.satellite, true)
    assert.equal(s.upgrades.bioweapon, undefined)
    s = reducer(s, { type: 'upgrade', id: 'satellite' })
    s = reducer(s, { type: 'upgrade', id: 'satellite' })
    assert.equal(reducer(s, { type: 'upgrade', id: 'satellite' }), s)
    s = reducer(s, { type: 'setDebugMode', enabled: false })
    s.biomass = UPGRADES.autoAttack.cost + 7
    assert.equal(reducer(s, { type: 'upgrade', id: 'autoAttack' }), s)
    s = reducer(s, { type: 'upgrade', id: 'knife' })
    s = reducer(s, { type: 'upgrade', id: 'ak5' })
    s.biomass = UPGRADES.autoAttack.cost + 7
    s = reducer(s, { type: 'upgrade', id: 'autoAttack' })
    assert.equal(s.biomass, 7)
  } finally {
    await server.close()
  }
})

test('upgrade availability matches purchase cost, prerequisites and debug mode', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer, canPurchaseUpgrade, hasAvailableUpgrade } = await server.ssrLoadModule('/src/game/engine.ts')
    const { LEVELED_UPGRADES, UPGRADE_ORDER, UPGRADES } = await server.ssrLoadModule('/src/game/data.ts')
    let s = initialState()
    assert.equal(hasAvailableUpgrade(s), false)
    s.biomass = 7
    assert.equal(hasAvailableUpgrade(s), false)
    s.biomass = 8
    assert.equal(hasAvailableUpgrade(s), true)
    assert.equal(canPurchaseUpgrade(s, 'ak5'), false)
    s = reducer(s, { type: 'upgrade', id: 'knife' })
    s.biomass = UPGRADES.ak5.cost - 1
    assert.equal(hasAvailableUpgrade(s), false)
    s.biomass = UPGRADES.ak5.cost
    assert.equal(hasAvailableUpgrade(s), true)
    s.biomass = 0
    s = reducer(s, { type: 'setDebugMode', enabled: true })
    assert.equal(hasAvailableUpgrade(s), true)
    assert.equal(canPurchaseUpgrade(s, 'autoAttack'), true)
    s.upgrades = Object.fromEntries(UPGRADE_ORDER.map((id) => [id, true]))
    s.upgradeLevels = Object.fromEntries(LEVELED_UPGRADES.map((id) => [id, 3]))
    assert.equal(hasAvailableUpgrade(s), false)
    assert.equal(canPurchaseUpgrade(s, 'invalid'), false)
  } finally {
    await server.close()
  }
})

test('low-output early game unlocks automation without hundreds of normal defeats', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer, getWideAreaRate, canPurchaseUpgrade } = await server.ssrLoadModule('/src/game/engine.ts')
    const { UPGRADES } = await server.ssrLoadModule('/src/game/data.ts')
    let s = initialState()
    for (const id of ['knife', 'ak5', 'autoAttack', 'meleeDrone']) {
      assert.equal(getWideAreaRate(s), 0)
      while (s.biomass < UPGRADES[id].cost) s = reducer(s, { type: 'defeat', source: 'player', kind: 'normal' })
      s = reducer(s, { type: 'upgrade', id })
      if (id === 'autoAttack') assert.ok(s.totalKills <= 75)
    }
    assert.ok(s.totalKills <= 160)
    assert.equal(getWideAreaRate(s), 10)
    s = reducer(s, { type: 'tick', dt: 16 })
    s = reducer(s, { type: 'upgrade', id: 'meleeDrone' })
    s = reducer(s, { type: 'tick', dt: 17 })
    s = reducer(s, { type: 'upgrade', id: 'meleeDrone' })
    const wait = Math.ceil((UPGRADES.clone.cost - s.biomass) / getWideAreaRate(s))
    s = reducer(s, { type: 'tick', dt: wait - 1 })
    assert.equal(canPurchaseUpgrade(s, 'clone'), false)
    s = reducer(s, { type: 'tick', dt: 1 })
    assert.equal(canPurchaseUpgrade(s, 'clone'), true)
    s = reducer(s, { type: 'upgrade', id: 'clone' })
    assert.ok(getWideAreaRate(s) > 120 && getWideAreaRate(s) < 130)
  } finally {
    await server.close()
  }
})

test('leveled upgrades increase to three without blocking the next unlock', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer, canPurchaseUpgrade, getUpgradeLevel } = await server.ssrLoadModule('/src/game/engine.ts')
    const { LEVELED_UPGRADES, UPGRADE_ORDER, UPGRADES, satelliteStats, upgradeCost } = await server.ssrLoadModule('/src/game/data.ts')
    assert.deepEqual(UPGRADE_ORDER.slice(3), ['meleeDrone', 'clone', 'gunDrone', 'suicideDrone', 'satellite', 'bioweapon'])
    assert.deepEqual([0, 1, 2].map((level) => upgradeCost('clone', level)), [3_500, 7_000, 14_000])
    assert.deepEqual([0, 1, 2].map((level) => upgradeCost('gunDrone', level)), [100_000, 200_000, 400_000])
    assert.deepEqual([0, 1, 2].map((level) => upgradeCost('suicideDrone', level)), [1_000_000, 2_000_000, 4_000_000])
    assert.deepEqual([0, 1, 2].map((level) => upgradeCost('satellite', level)), [15_000_000, 30_000_000, 60_000_000])
    let s = initialState()
    s.upgrades.autoAttack = true
    s.biomass = UPGRADES.meleeDrone.cost * 7 + UPGRADES.clone.cost
    assert.equal(canPurchaseUpgrade(s, 'clone'), false)
    s = reducer(s, { type: 'upgrade', id: 'meleeDrone' })
    assert.equal(getUpgradeLevel(s, 'meleeDrone'), 1)
    assert.equal(canPurchaseUpgrade(s, 'clone'), true)
    s = reducer(s, { type: 'upgrade', id: 'meleeDrone' })
    assert.equal(getUpgradeLevel(s, 'meleeDrone'), 2)
    s = reducer(s, { type: 'upgrade', id: 'meleeDrone' })
    assert.equal(getUpgradeLevel(s, 'meleeDrone'), 3)
    assert.equal(s.biomass, UPGRADES.clone.cost)
    assert.equal(canPurchaseUpgrade(s, 'meleeDrone'), false)
    s = reducer(s, { type: 'upgrade', id: 'clone' })
    s.biomass = 99_999
    assert.equal(canPurchaseUpgrade(s, 'gunDrone'), false)
    s.biomass = 100_000
    s = reducer(s, { type: 'upgrade', id: 'gunDrone' })
    assert.equal(getUpgradeLevel(s, 'gunDrone'), 1)
    assert.equal(s.biomass, 0)
    s.biomass = 999_999
    assert.equal(canPurchaseUpgrade(s, 'suicideDrone'), false)
    s.biomass = 1_000_000
    s = reducer(s, { type: 'upgrade', id: 'suicideDrone' })
    assert.equal(getUpgradeLevel(s, 'suicideDrone'), 1)
    assert.equal(s.biomass, 0)
    s.biomass = 14_999_999
    assert.equal(canPurchaseUpgrade(s, 'satellite'), false)
    s.biomass = 15_000_000
    s = reducer(s, { type: 'upgrade', id: 'satellite' })
    assert.equal(getUpgradeLevel(s, 'satellite'), 1)
    assert.equal(s.biomass, 0)
    s.biomass = 224_999_999
    assert.equal(canPurchaseUpgrade(s, 'bioweapon'), false)
    s.biomass = 225_000_000
    s = reducer(s, { type: 'upgrade', id: 'bioweapon' })
    assert.equal(s.upgrades.bioweapon, true)
    assert.equal(s.biomass, 0)
    s = reducer(s, { type: 'setDebugMode', enabled: true })
    for (const id of LEVELED_UPGRADES) {
      while (canPurchaseUpgrade(s, id)) s = reducer(s, { type: 'upgrade', id })
      assert.equal(getUpgradeLevel(s, id), 3)
    }
    assert.deepEqual([1, 2, 3].map(satelliteStats), [
      { radius: 8, interval: 12 }, { radius: 10, interval: 9 }, { radius: 12, interval: 6 },
    ])
  } finally {
    await server.close()
  }
})

test('all maximum upgrades and bananas leave about three minutes of wide-area extermination', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer, getUpgradeLevel, getWideAreaRate } = await server.ssrLoadModule('/src/game/engine.ts')
    const { UPGRADE_ORDER, LEVELED_UPGRADES, MAX_UPGRADE_LEVEL, MAX_BANANAS, upgradeCost, bananaCost } = await server.ssrLoadModule('/src/game/data.ts')
    let s = initialState()
    const earn = (amount) => {
      while (s.biomass < amount) {
        const rate = getWideAreaRate(s)
        const next = rate === 0
          ? reducer(s, { type: 'defeat', source: 'player' })
          : reducer(s, { type: 'tick', dt: (amount - s.biomass + 1) / rate })
        assert.ok(next.biomass > s.biomass, 'progress stalled before reaching the next purchase')
        s = next
      }
    }
    for (const id of UPGRADE_ORDER) {
      const levels = LEVELED_UPGRADES.includes(id) ? MAX_UPGRADE_LEVEL : 1
      for (let level = 0; level < levels; level++) {
        earn(upgradeCost(id, level))
        const next = reducer(s, { type: 'upgrade', id })
        assert.notEqual(next, s, `cannot purchase ${id} level ${level + 1}`)
        s = next
      }
    }
    for (let count = 0; count < MAX_BANANAS; count++) {
      earn(bananaCost(count))
      const next = reducer(s, { type: 'buyBanana' })
      assert.notEqual(next, s, `cannot purchase banana ${count + 1}`)
      s = next
    }
    for (const id of LEVELED_UPGRADES) assert.equal(getUpgradeLevel(s, id), MAX_UPGRADE_LEVEL)
    assert.equal(s.bananas, MAX_BANANAS)
    assert.ok(s.totalKills >= 460_000_000 && s.totalKills <= 461_000_000, `defeats: ${s.totalKills}`)
    assert.equal(s.wonAt, null)
    const fullyUpgradedAt = s.time
    s = reducer(s, { type: 'tick', dt: 179 })
    assert.ok(s.population > 0)
    s = reducer(s, { type: 'tick', dt: 1 })
    assert.equal(s.population, 0)
    assert.ok(s.wonAt - fullyUpgradedAt >= 179 && s.wonAt - fullyUpgradedAt <= 180, `clear time: ${s.wonAt - fullyUpgradedAt}`)
  } finally {
    await server.close()
  }
})

test('wide-area kills follow unlocked upgrades and preserve fractional progress', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer, getWideAreaRate, getWideAreaRates } = await server.ssrLoadModule('/src/game/engine.ts')
    let s = initialState()
    s = reducer(s, { type: 'tick', dt: 1 })
    assert.equal(s.population, initialState().population)
    assert.equal(getWideAreaRate(s), 0)
    s.upgrades.meleeDrone = true
    const firstRate = getWideAreaRate(s)
    assert.equal(firstRate, 10)
    s = reducer(s, { type: 'tick', dt: 1.4 / firstRate })
    assert.equal(s.totalKills, 1)
    assert.ok(Math.abs(s.wideAreaRemainder - 0.4) < 1e-9)
    s = reducer(s, { type: 'tick', dt: 0.7 / firstRate })
    assert.equal(s.totalKills, 2)
    assert.equal(s.biomass, 2)
    assert.equal(s.stats.killsBy.meleeDrone, 2)
    s.upgradeLevels.meleeDrone = 2
    const secondRate = getWideAreaRate(s)
    s.upgradeLevels.meleeDrone = 3
    const thirdRate = getWideAreaRate(s)
    assert.ok(secondRate > firstRate && thirdRate > secondRate)
    assert.ok(thirdRate - secondRate > secondRate - firstRate)
    s.upgrades.clone = true
    const rates = getWideAreaRates(s)
    assert.ok(rates.find((entry) => entry.source === 'clone').rate > 0)
    assert.equal(rates.find((entry) => entry.source === 'infection').rate, 0)
    assert.ok(getWideAreaRate(s) > thirdRate * 2.7)
    s = reducer(s, { type: 'defeat', source: 'player', kind: 'muscle' })
    assert.equal(s.totalKills, 102)
    assert.equal(s.stats.killsBy.player, 100)
    s = reducer(s, { type: 'tick', dt: 1 })
    assert.ok(s.stats.killsBy.clone > 0)
    assert.equal(Object.values(s.stats.killsBy).reduce((sum, count) => sum + count, 0), s.totalKills)
  } finally {
    await server.close()
  }
})

test('wide-area rates accelerate with progress and reach 3000000 at maximum', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer, getWideAreaRate } = await server.ssrLoadModule('/src/game/engine.ts')
    const { LEVELED_UPGRADES, INITIAL_POPULATION } = await server.ssrLoadModule('/src/game/data.ts')
    let s = initialState()
    for (const id of LEVELED_UPGRADES) {
      s.upgrades[id] = true
      s.upgradeLevels[id] = 3
    }
    const beforeInfection = getWideAreaRate(s)
    assert.ok(beforeInfection > 1_017_000 && beforeInfection < 1_019_000)
    s.upgrades.bioweapon = true
    assert.equal(getWideAreaRate(s), 3_000_000)
    for (let i = 0; i < 3333; i++) s = reducer(s, { type: 'tick', dt: 0.1 })
    assert.ok(s.population > 0)
    s = reducer(s, { type: 'tick', dt: 0.1 })
    assert.equal(s.population, 0)
    assert.equal(s.totalKills, INITIAL_POPULATION)
    assert.equal(s.biomass, INITIAL_POPULATION)
    assert.equal(Object.values(s.stats.killsBy).reduce((sum, count) => sum + count, 0), INITIAL_POPULATION)
    assert.ok(Math.abs(s.wonAt - INITIAL_POPULATION / 3_000_000) < 1e-6)
    assert.equal(reducer(s, { type: 'tick', dt: 1 }).totalKills, INITIAL_POPULATION)
  } finally {
    await server.close()
  }
})

test('bananas can be bought repeatedly, increase in price, and stop at the limit', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer, canPurchaseBanana } = await server.ssrLoadModule('/src/game/engine.ts')
    const { bananaCost, MAX_BANANAS } = await server.ssrLoadModule('/src/game/data.ts')
    const costs = Array.from({ length: MAX_BANANAS }, (_, count) => bananaCost(count))
    assert.equal(costs[0], 25)
    assert.equal(costs[MAX_BANANAS - 1], 100_000_000)
    assert.ok(costs.every((cost, index) => index === 0 || cost > costs[index - 1]))
    const ratio = (100_000_000 / 25) ** (1 / (MAX_BANANAS - 1))
    assert.ok(costs.every((cost, index) => index === 0 || Math.abs(cost / costs[index - 1] / ratio - 1) < 0.01))
    let s = initialState()
    assert.equal(canPurchaseBanana(s), false)
    assert.equal(reducer(s, { type: 'buyBanana' }), s)
    s.biomass = costs[0] - 1
    assert.equal(canPurchaseBanana(s), false)
    s.biomass = costs[0]
    assert.equal(canPurchaseBanana(s), true)
    assert.equal(canPurchaseBanana(reducer(s, { type: 'buyBanana' })), false)
    s.biomass = costs[0] + costs[1]
    s = reducer(s, { type: 'buyBanana' })
    assert.equal(s.bananas, 1)
    assert.equal(s.biomass, costs[1])
    assert.deepEqual(s.upgrades, {})
    s = reducer(s, { type: 'buyBanana' })
    assert.equal(s.bananas, 2)
    assert.equal(s.biomass, 0)
    assert.equal(canPurchaseBanana(s), false)
    assert.equal(reducer(s, { type: 'buyBanana' }), s)
    s = reducer(s, { type: 'setDebugMode', enabled: true })
    assert.equal(canPurchaseBanana(s), true)
    for (let i = 2; i < MAX_BANANAS; i++) s = reducer(s, { type: 'buyBanana' })
    assert.equal(s.bananas, MAX_BANANAS)
    assert.equal(s.biomass, 0)
    assert.equal(canPurchaseBanana(s), false)
    assert.equal(reducer(s, { type: 'buyBanana' }), s)
    assert.equal(reducer(s, { type: 'reset' }).bananas, 0)
    const last = initialState()
    last.bananas = MAX_BANANAS - 1
    last.biomass = costs[MAX_BANANAS - 1] - 1
    assert.equal(canPurchaseBanana(last), false)
    last.biomass++
    assert.equal(canPurchaseBanana(last), true)
    const maxed = reducer(last, { type: 'buyBanana' })
    assert.equal(maxed.bananas, MAX_BANANAS)
    assert.equal(maxed.biomass, 0)
    assert.equal(canPurchaseBanana(maxed), false)
  } finally {
    await server.close()
  }
})

test('native spawn timing and capacity scale with bananas and remaining population', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { advanceNativeSpawns } = await server.ssrLoadModule('/src/game/engine.ts')
    const { nativeSpawnLimit } = await server.ssrLoadModule('/src/game/data.ts')
    assert.equal(nativeSpawnLimit(0), 8)
    assert.equal(nativeSpawnLimit(1), 1007)
    assert.equal(nativeSpawnLimit(10), 10000)
    assert.deepEqual(advanceNativeSpawns(0, 0.99, 0, 100, 0), { count: 0, elapsed: 0.99 })
    assert.equal(advanceNativeSpawns(0.99, 0.01, 0, 100, 0).count, 1)
    assert.equal(advanceNativeSpawns(0, 0.81, 8, 100, 1).count, 21)
    assert.equal(advanceNativeSpawns(0, 5, 0, 10000, 10).count, 8569)
    assert.deepEqual(advanceNativeSpawns(0, 100, 0, 10000, 10), { count: 10000, elapsed: 0 })
    assert.deepEqual(advanceNativeSpawns(0, 100, 0, 3, 10), { count: 3, elapsed: 0 })
    assert.deepEqual(advanceNativeSpawns(0.5, 100, 8, 100, 0), { count: 0, elapsed: 0 })
    assert.deepEqual(advanceNativeSpawns(0, 100, 0, 0, 20), { count: 0, elapsed: 0 })
  } finally {
    await server.close()
  }
})

test('special natives use population-weighted rewards', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { initialState, reducer } = await server.ssrLoadModule('/src/game/engine.ts')
    const { NATIVE_KINDS, chooseNativeKind } = await server.ssrLoadModule('/src/game/nativeKinds.ts')
    assert.equal(NATIVE_KINDS.muscle.health, 5)
    assert.equal(NATIVE_KINDS['three-head'].health, 10)
    for (const [bananas, giant, muscle] of [[0, 0.001, 0.01], [5, 0.005477226, 0.028284271], [10, 0.03, 0.08]]) {
      assert.equal(chooseNativeKind(bananas, 10000, giant - 0.000001), 'three-head')
      assert.equal(chooseNativeKind(bananas, 10000, giant + 0.000001), 'muscle')
      assert.equal(chooseNativeKind(bananas, 10000, giant + muscle - 0.000001), 'muscle')
      assert.equal(chooseNativeKind(bananas, 10000, giant + muscle + 0.000001), 'normal')
      assert.equal(chooseNativeKind(bananas, 9999, 0), 'muscle')
      assert.equal(chooseNativeKind(bananas, 9999, muscle + 0.000001), 'normal')
      assert.equal(chooseNativeKind(bananas, 99, 0), 'normal')
    }
    let s = initialState()
    s = reducer(s, { type: 'defeat', source: 'player', kind: 'muscle' })
    s = reducer(s, { type: 'defeat', source: 'ak5', kind: 'three-head' })
    assert.equal(s.population, initialState().population - 10100)
    assert.equal(s.biomass, 10100)
    assert.equal(s.totalKills, 10100)
    assert.deepEqual(s.stats.killsBy, { player: 100, ak5: 10000 })
    s.population = 25
    s.time = 42
    s = reducer(s, { type: 'defeat', source: 'ak5', kind: 'three-head' })
    assert.equal(s.population, 0)
    assert.equal(s.biomass, 10125)
    assert.equal(s.totalKills, 10125)
    assert.equal(s.stats.killsBy.ak5, 10025)
    assert.equal(s.wonAt, 42)
    assert.equal(reducer(s, { type: 'defeat', source: 'player', kind: 'muscle' }), s)
    let gold = initialState()
    gold = reducer(gold, { type: 'defeat', source: 'player', kind: 'gold' })
    assert.equal(gold.population, initialState().population - 1_000_000)
    assert.equal(gold.biomass, 1_000_000)
    assert.equal(gold.totalKills, 1_000_000)
    assert.equal(gold.stats.killsBy.player, 1_000_000)
    gold.population = 42
    gold = reducer(gold, { type: 'defeat', source: 'player', kind: 'gold' })
    assert.equal(gold.population, 0)
    assert.equal(gold.biomass, 1_000_042)
  } finally {
    await server.close()
  }
})

test('gold natives appear only at banana levels 9 and 10 with the specified probabilities', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { NATIVE_KINDS, chooseNativeKind } = await server.ssrLoadModule('/src/game/nativeKinds.ts')
    assert.deepEqual(NATIVE_KINDS.gold, { health: 20, value: 1_000_000, size: 1 })
    assert.notEqual(chooseNativeKind(8, 1_000_000, 0), 'gold')
    assert.notEqual(chooseNativeKind(10, 999_999, 0), 'gold')
    for (const [bananas, probability] of [[9, 0.001], [10, 0.003]]) {
      assert.equal(chooseNativeKind(bananas, 1_000_000, 0), 'gold')
      assert.equal(chooseNativeKind(bananas, 1_000_000, probability - 1e-10), 'gold')
      assert.notEqual(chooseNativeKind(bananas, 1_000_000, probability), 'gold')
      let count = 0
      for (let i = 0; i < 100_000; i++) {
        if (chooseNativeKind(bananas, 1_000_000, (i + 0.5) / 100_000) === 'gold') count++
      }
      assert.equal(count, probability * 100_000)
    }
  } finally {
    await server.close()
  }
})

test('only gold natives are invulnerable during their first three seconds', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { isNativeInvulnerable } = await server.ssrLoadModule('/src/game/nativeKinds.ts')
    assert.equal(isNativeInvulnerable('gold', 10000, 10000), true)
    assert.equal(isNativeInvulnerable('gold', 10000, 12999), true)
    assert.equal(isNativeInvulnerable('gold', 10000, 13000), false)
    for (const kind of ['normal', 'muscle', 'three-head']) {
      assert.equal(isNativeInvulnerable(kind, 10000, 10000), false)
    }
  } finally {
    await server.close()
  }
})

test('old saves are not loaded and new saves survive reload', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const storage = new Map([['alien-incremental-save-v1', JSON.stringify({ version: 1, population: 42 })]])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
  })
  try {
    const { initialState, loadState, reducer, saveState } = await server.ssrLoadModule('/src/game/engine.ts')
    assert.deepEqual(loadState(), initialState())
    const state = reducer(initialState(), { type: 'defeat', source: 'player' })
    saveState(state)
    assert.deepEqual(loadState(), state)
    const legacy = JSON.parse(storage.get('alien-incremental-save-v3'))
    delete legacy.debugMode
    delete legacy.bananas
    storage.set('alien-incremental-save-v3', JSON.stringify(legacy))
    assert.deepEqual(loadState(), state)
    const debugState = reducer(state, { type: 'setDebugMode', enabled: true })
    const upgraded = reducer(debugState, { type: 'upgrade', id: 'knife' })
    saveState(upgraded)
    assert.equal(loadState().debugMode, false)
    assert.equal(loadState().upgrades.knife, true)
    assert.equal(loadState().biomass, state.biomass)
    const withBanana = reducer(upgraded, { type: 'buyBanana' })
    saveState(withBanana)
    assert.equal(loadState().bananas, 1)
    assert.equal(loadState().debugMode, false)
    assert.ok(storage.has('alien-incremental-save-v1'))
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
    await server.close()
  }
})

import { bananaCost, INITIAL_POPULATION, isLeveledUpgrade, LEVELED_UPGRADES, MAX_BANANAS, MAX_UPGRADE_LEVEL, nativeSpawnBatchSize, nativeSpawnInterval, nativeSpawnLimit, upgradeCost, UPGRADES, UPGRADE_ORDER, WIDE_AREA_MAX_RATES, type LeveledUpgradeId, type UpgradeId } from './data'
import { NATIVE_KINDS, type NativeKind } from './nativeKinds'

export interface GameState {
  version: 3
  population: number
  biomass: number
  bananas: number
  storySeen: boolean
  debugMode: boolean
  autoAttackEnabled: boolean
  totalKills: number
  wideAreaRemainder: number
  upgrades: Partial<Record<UpgradeId, boolean>>
  upgradeLevels: Partial<Record<LeveledUpgradeId, number>>
  stats: { killsBy: Record<string, number> }
  log: { t: number; msg: string }[]
  time: number
  wonAt: number | null
  world: { player: { x: number; z: number } }
}

export type Action =
  | { type: 'tick'; dt: number }
  | { type: 'startGame' }
  | { type: 'defeat'; source: string; kind?: NativeKind }
  | { type: 'upgrade'; id: UpgradeId }
  | { type: 'buyBanana' }
  | { type: 'setDebugMode'; enabled: boolean }
  | { type: 'setAutoAttack'; enabled: boolean }
  | { type: 'movePlayer'; dx: number; dz: number }
  | { type: 'reset' }

export const WORLD_GRID = { minX: -40, maxX: 40, minZ: -40, maxZ: 40 } as const
const PREVIOUS_WORLD_GRID = { minX: -48, maxX: 48, minZ: -48, maxZ: 48 } as const
const WIDE_AREA_MAX_RATE = Object.values(WIDE_AREA_MAX_RATES).reduce((sum, rate) => sum + rate, 0)
const WIDE_AREA_INITIAL_RATE = 10
const WIDE_AREA_UNLOCK_PROGRESS = 3
const WIDE_AREA_LEVEL_PROGRESS = 2
const WIDE_AREA_MAX_PROGRESS = LEVELED_UPGRADES.length * (WIDE_AREA_UNLOCK_PROGRESS + (MAX_UPGRADE_LEVEL - 1) * WIDE_AREA_LEVEL_PROGRESS) + WIDE_AREA_UNLOCK_PROGRESS

export function getUpgradeLevel(state: Pick<GameState, 'upgrades' | 'upgradeLevels'>, id: LeveledUpgradeId) {
  return state.upgrades[id] ? state.upgradeLevels[id] ?? 1 : 0
}

export function getWideAreaRates(state: Pick<GameState, 'upgrades' | 'upgradeLevels'>) {
  let progress = 0
  const rates = (Object.entries(WIDE_AREA_MAX_RATES) as [keyof typeof WIDE_AREA_MAX_RATES, number][]).map(([id, maxRate]) => {
    const level = id === 'bioweapon' ? Number(!!state.upgrades.bioweapon) : getUpgradeLevel(state, id)
    if (level > 0) progress += WIDE_AREA_UNLOCK_PROGRESS + (level - 1) * WIDE_AREA_LEVEL_PROGRESS
    return {
      source: id === 'bioweapon' ? 'infection' : id,
      rate: id === 'bioweapon' ? maxRate * level : maxRate * level / MAX_UPGRADE_LEVEL,
    }
  })
  if (progress === 0) return rates
  const weight = rates.reduce((total, entry) => total + entry.rate, 0)
  const totalRate = WIDE_AREA_INITIAL_RATE * (WIDE_AREA_MAX_RATE / WIDE_AREA_INITIAL_RATE) ** (
    (progress - WIDE_AREA_UNLOCK_PROGRESS) / (WIDE_AREA_MAX_PROGRESS - WIDE_AREA_UNLOCK_PROGRESS)
  )
  return rates.map((entry) => ({ ...entry, rate: entry.rate * totalRate / weight }))
}

export function getWideAreaRate(state: Pick<GameState, 'upgrades' | 'upgradeLevels'>) {
  return getWideAreaRates(state).reduce((total, entry) => total + entry.rate, 0)
}

export function canPurchaseUpgrade(state: Pick<GameState, 'upgrades' | 'upgradeLevels' | 'biomass' | 'debugMode'>, id: UpgradeId) {
  const index = UPGRADE_ORDER.indexOf(id)
  const upgrade = UPGRADES[id]
  if (!upgrade || index < 0) return false
  const level = isLeveledUpgrade(id) ? getUpgradeLevel(state, id) : Number(!!state.upgrades[id])
  const maxLevel = isLeveledUpgrade(id) ? MAX_UPGRADE_LEVEL : 1
  return level < maxLevel && (state.debugMode || ((level > 0 || index === 0 || !!state.upgrades[UPGRADE_ORDER[index - 1]])
    && state.biomass >= upgradeCost(id, level)))
}

export function hasAvailableUpgrade(state: Pick<GameState, 'upgrades' | 'upgradeLevels' | 'biomass' | 'debugMode'>) {
  return UPGRADE_ORDER.some((id) => canPurchaseUpgrade(state, id))
}

export function canPurchaseBanana(state: Pick<GameState, 'bananas' | 'biomass' | 'debugMode'>) {
  return state.bananas < MAX_BANANAS && (state.debugMode || state.biomass >= bananaCost(state.bananas))
}

export function advanceNativeSpawns(elapsed: number, dt: number, currentCount: number, population: number, bananas: number) {
  const slots = Math.max(0, Math.min(nativeSpawnLimit(bananas), population) - currentCount)
  if (slots === 0) return { count: 0, elapsed: 0 }
  const interval = nativeSpawnInterval(bananas)
  const time = elapsed + dt
  const waves = Math.floor(time / interval)
  const count = Math.min(slots, waves * nativeSpawnBatchSize(bananas))
  return { count, elapsed: count === slots ? 0 : time - waves * interval }
}

export function initialState(): GameState {
  return {
    version: 3,
    population: INITIAL_POPULATION,
    biomass: 0,
    bananas: 0,
    storySeen: false,
    debugMode: false,
    autoAttackEnabled: true,
    totalKills: 0,
    wideAreaRemainder: 0,
    upgrades: {},
    upgradeLevels: {},
    stats: { killsBy: {} },
    log: [{ t: 0, msg: '惑星に着陸した。現地生物10億体を確認。殲滅を開始せよ。' }],
    time: 0,
    wonAt: null,
    world: { player: { x: 0, z: 2 } },
  }
}

export function reducer(prev: GameState, action: Action): GameState {
  if (action.type === 'reset') return initialState()
  const s = structuredClone(prev)
  switch (action.type) {
    case 'startGame':
      s.storySeen = true
      break
    case 'tick':
      if (Number.isFinite(action.dt) && action.dt > 0 && s.wonAt === null) {
        const rates = getWideAreaRates(s)
        const rate = rates.reduce((total, entry) => total + entry.rate, 0)
        const elapsed = rate > 0 ? Math.min(action.dt, (s.population - s.wideAreaRemainder) / rate) : action.dt
        s.time += elapsed
        const progress = s.wideAreaRemainder + rate * elapsed
        const count = Math.min(s.population, Math.floor(progress + Number.EPSILON * Math.max(1, progress) * 4))
        s.wideAreaRemainder = count === s.population ? 0 : Math.max(0, progress - count)
        if (count > 0) {
          s.population -= count
          s.biomass += count
          s.totalKills += count
          let allocated = 0
          let cumulativeRate = 0
          for (const entry of rates) {
            cumulativeRate += entry.rate
            const cumulativeCount = Math.round(count * cumulativeRate / rate)
            const share = cumulativeCount - allocated
            if (share > 0) s.stats.killsBy[entry.source] = (s.stats.killsBy[entry.source] ?? 0) + share
            allocated = cumulativeCount
          }
          if (s.population === 0) {
            s.wonAt = s.time
            s.log.unshift({ t: s.time, msg: '最後の現地生物を排除した。' })
          }
        }
      }
      break
    case 'defeat': {
      if (s.population <= 0) return prev
      const count = Math.min(s.population, NATIVE_KINDS[action.kind ?? 'normal'].value)
      s.population -= count
      s.biomass += count
      s.totalKills += count
      s.stats.killsBy[action.source] = (s.stats.killsBy[action.source] ?? 0) + count
      if (s.population === 0) {
        s.wonAt = s.time
        s.log.unshift({ t: s.time, msg: '最後の現地生物を排除した。' })
      }
      break
    }
    case 'upgrade': {
      if (!canPurchaseUpgrade(s, action.id)) return prev
      const upgrade = UPGRADES[action.id]
      const level = isLeveledUpgrade(action.id) ? getUpgradeLevel(s, action.id) : 0
      if (!s.debugMode) s.biomass -= upgradeCost(action.id, level)
      s.upgrades[action.id] = true
      if (isLeveledUpgrade(action.id)) s.upgradeLevels[action.id] = level + 1
      s.log.unshift({ t: s.time, msg: level ? `「${upgrade.name}」をLv${level + 1}に強化した。` : `「${upgrade.name}」を解放した。` })
      s.log = s.log.slice(0, 40)
      break
    }
    case 'buyBanana': {
      const cost = bananaCost(s.bananas)
      if (!canPurchaseBanana(s)) return prev
      if (!s.debugMode) s.biomass -= cost
      s.bananas++
      break
    }
    case 'setDebugMode':
      s.debugMode = action.enabled
      break
    case 'setAutoAttack':
      if (!s.upgrades.autoAttack) return prev
      s.autoAttackEnabled = action.enabled
      break
    case 'movePlayer':
      if (!Number.isFinite(action.dx) || !Number.isFinite(action.dz)) return prev
      s.world.player = {
        x: Math.max(WORLD_GRID.minX, Math.min(WORLD_GRID.maxX, s.world.player.x + action.dx)),
        z: Math.max(WORLD_GRID.minZ, Math.min(WORLD_GRID.maxZ, s.world.player.z + action.dz)),
      }
      break
  }
  return s
}

const SAVE_KEY = 'alien-incremental-save-v3'
const LEGACY_SAVE_KEY = 'alien-incremental-save-v2'
const LEGACY_MAX_BANANAS = 20

export function loadState(): GameState {
  try {
    const raw = localStorage.getItem(SAVE_KEY) ?? localStorage.getItem(LEGACY_SAVE_KEY)
    if (!raw) return initialState()
    const data: unknown = JSON.parse(raw)
    if (typeof data !== 'object' || data === null || !('version' in data) || (data.version !== 2 && data.version !== 3)) {
      console.error('セーブデータの形式が不正です')
      return initialState()
    }
    const saved = data as Omit<GameState, 'version' | 'storySeen'> & { version: 2 | 3; storySeen?: boolean }
    const savedBananas = saved.bananas === undefined ? 0 : saved.bananas
    const upgradeLevels = saved.upgradeLevels === undefined ? {} : saved.upgradeLevels
    const wideAreaRemainder = saved.wideAreaRemainder === undefined ? 0 : saved.wideAreaRemainder
    const autoAttackEnabled = saved.autoAttackEnabled === undefined ? true : saved.autoAttackEnabled
    if (!Number.isInteger(saved.population) || saved.population < 0 || saved.population > INITIAL_POPULATION
      || !Number.isFinite(saved.biomass) || saved.biomass < 0
      || !Number.isInteger(savedBananas) || savedBananas < 0 || savedBananas > (saved.version === 2 ? LEGACY_MAX_BANANAS : MAX_BANANAS)
      || !Number.isInteger(saved.totalKills) || saved.totalKills < 0
      || !Number.isFinite(wideAreaRemainder) || wideAreaRemainder < 0 || wideAreaRemainder >= 1
      || typeof autoAttackEnabled !== 'boolean'
      || (saved.storySeen !== undefined && typeof saved.storySeen !== 'boolean')
      || !Number.isFinite(saved.time) || saved.time < 0
      || (saved.wonAt !== null && (!Number.isFinite(saved.wonAt) || saved.wonAt < 0))
      || !saved.world?.player || !Number.isInteger(saved.world.player.x) || !Number.isInteger(saved.world.player.z)
      || saved.world.player.x < PREVIOUS_WORLD_GRID.minX || saved.world.player.x > PREVIOUS_WORLD_GRID.maxX
      || saved.world.player.z < PREVIOUS_WORLD_GRID.minZ || saved.world.player.z > PREVIOUS_WORLD_GRID.maxZ
      || typeof saved.upgrades !== 'object' || saved.upgrades === null || Array.isArray(saved.upgrades)
      || Object.entries(saved.upgrades).some(([id, value]) => !UPGRADE_ORDER.includes(id as UpgradeId) || typeof value !== 'boolean')
      || typeof upgradeLevels !== 'object' || upgradeLevels === null || Array.isArray(upgradeLevels)
      || Object.entries(upgradeLevels).some(([id, level]) => !isLeveledUpgrade(id)
        || !Number.isInteger(level) || level < 1 || level > MAX_UPGRADE_LEVEL || !saved.upgrades[id])
      || typeof saved.stats?.killsBy !== 'object' || saved.stats.killsBy === null || Array.isArray(saved.stats.killsBy)
      || Object.values(saved.stats.killsBy).some((value) => !Number.isFinite(value) || value < 0)
      || !Array.isArray(saved.log)
      || !saved.log.every((entry) => typeof entry?.msg === 'string' && Number.isFinite(entry.t))) {
      console.error('セーブデータの内容が不正です')
      return initialState()
    }
    saved.log = saved.log.map((entry) => ({
      ...entry,
      msg: entry.msg.replaceAll('現生類', '現地生物').replaceAll('原生類', '現地生物').replaceAll('原生生物', '現地生物'),
    }))
    saved.world.player = {
      x: Math.max(WORLD_GRID.minX, Math.min(WORLD_GRID.maxX, saved.world.player.x)),
      z: Math.max(WORLD_GRID.minZ, Math.min(WORLD_GRID.maxZ, saved.world.player.z)),
    }
    const bananas = saved.version === 2 ? Math.ceil(savedBananas / 2) : savedBananas
    return { ...saved, version: 3, bananas, upgradeLevels, wideAreaRemainder, autoAttackEnabled, storySeen: saved.storySeen ?? true, debugMode: false }
  } catch (error) {
    console.error('セーブデータを読み込めませんでした', error)
    return initialState()
  }
}

export function saveState(s: GameState) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...s, debugMode: false }))
  } catch (error) {
    console.error('セーブデータを保存できませんでした', error)
  }
}

export function clearSave() {
  localStorage.removeItem(SAVE_KEY)
  localStorage.removeItem(LEGACY_SAVE_KEY)
}

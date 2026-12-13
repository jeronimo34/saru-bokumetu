export type WeaponId = 'hand' | 'knife' | 'ak5'
export type UpgradeId =
  | 'knife'
  | 'ak5'
  | 'autoAttack'
  | 'clone'
  | 'meleeDrone'
  | 'gunDrone'
  | 'suicideDrone'
  | 'bioweapon'
  | 'satellite'

export const LEVELED_UPGRADES = ['clone', 'meleeDrone', 'gunDrone', 'suicideDrone', 'satellite'] as const
export type LeveledUpgradeId = typeof LEVELED_UPGRADES[number]
export const MAX_UPGRADE_LEVEL = 3

export function agentCount(level: number) {
  return level === 3 ? 5 : level
}

export function isLeveledUpgrade(id: string): id is LeveledUpgradeId {
  return LEVELED_UPGRADES.some((candidate) => candidate === id)
}

export function upgradeCost(id: UpgradeId, currentLevel: number) {
  return UPGRADES[id].cost * 2 ** currentLevel
}

export function satelliteStats(level: number) {
  return { radius: 8 + (level - 1) * 2, interval: 12 - (level - 1) * 3 }
}

export const INITIAL_POPULATION = 1_000_000_000
export const MAX_BANANAS = 10

export const WIDE_AREA_MAX_RATES = {
  meleeDrone: 39_375,
  clone: 78_750,
  gunDrone: 157_500,
  suicideDrone: 301_875,
  satellite: 735_000,
  bioweapon: 1_687_500,
} as const

export function bananaCost(count: number) {
  return Math.round(25 * (100_000_000 / 25) ** (count / (MAX_BANANAS - 1)))
}

export function nativeSpawnLimit(bananas: number) {
  return Math.round(8 + bananas * 9992 / MAX_BANANAS)
}

export function nativeSpawnBatchSize(bananas: number) {
  return Math.ceil(nativeSpawnLimit(bananas) / 48)
}

export function nativeSpawnInterval(bananas: number) {
  return 0.9 ** (bananas * 2)
}

export const UPGRADES: Record<UpgradeId, { name: string; cost: number; description: string }> = {
  knife: { name: 'ナイフ', cost: 8, description: '通常種を一撃で倒す。購入すると自動装備。' },
  ak5: { name: 'AK5', cost: 25, description: '正面90°の範囲にいる現地生物へ自動で発砲する。購入すると自動装備。' },
  autoAttack: { name: '自動追跡', cost: 40, description: '近くの敵を探し、自動で追跡して攻撃する。' },
  clone: { name: 'クローン', cost: 3_500, description: '銃を装備したクローンが敵を追いかけ、自動で発砲する。Lv3で5体。' },
  meleeDrone: { name: '近接ドローン', cost: 80, description: '敵に接近して自動で攻撃する。Lv3で5体。' },
  gunDrone: { name: '銃付きドローン', cost: 100_000, description: '敵に向けて自動で発砲する。Lv3で5体。' },
  suicideDrone: { name: '自爆ドローン', cost: 1_000_000, description: '宇宙船から出撃し、広範囲の敵を攻撃する。Lv3で5体。' },
  bioweapon: { name: '感染', cost: 225_000_000, description: '倒された現地生物がゾンビ化する。ゾンビに噛まれて死亡した生物は50%の確率でゾンビ化する。' },
  satellite: { name: '衛星兵器', cost: 15_000_000, description: '広範囲に10ダメージ。強化すると攻撃範囲と頻度が増える。' },
}

export const UPGRADE_ORDER: UpgradeId[] = [
  'knife', 'ak5', 'autoAttack', 'meleeDrone', 'clone', 'gunDrone', 'suicideDrone', 'satellite', 'bioweapon',
]

export function currentWeapon(upgrades: Partial<Record<UpgradeId, boolean>>): WeaponId {
  return upgrades.ak5 ? 'ak5' : upgrades.knife ? 'knife' : 'hand'
}

import { MAX_BANANAS } from './data'

export type NativeKind = 'normal' | 'muscle' | 'three-head' | 'gold'

export const NATIVE_KINDS: Record<NativeKind, { health: number; value: number; size: number }> = {
  normal: { health: 3, value: 1, size: 1 },
  muscle: { health: 5, value: 100, size: 1.55 },
  'three-head': { health: 10, value: 10000, size: 2.8 },
  gold: { health: 20, value: 1_000_000, size: 1 },
}

export function isNativeInvulnerable(kind: NativeKind, spawnedAt: number, now: number) {
  return kind === 'gold' && now - spawnedAt < 3000
}

export function chooseNativeKind(bananas: number, population: number, roll: number): NativeKind {
  const progress = Math.max(0, Math.min(MAX_BANANAS, bananas)) / MAX_BANANAS
  const goldChance = bananas >= 9 && population >= NATIVE_KINDS.gold.value ? (bananas >= 10 ? 0.003 : 0.001) : 0
  const giantChance = population >= NATIVE_KINDS['three-head'].value ? 0.001 * 30 ** progress : 0
  const muscleChance = population >= NATIVE_KINDS.muscle.value ? 0.01 * 8 ** progress : 0
  if (roll < goldChance) return 'gold'
  if (roll < goldChance + giantChance) return 'three-head'
  if (roll < goldChance + giantChance + muscleChance) return 'muscle'
  return 'normal'
}

import { advanceTowards, type Point } from './navigation'
import type { NativeKind } from './nativeKinds'

export const ZOMBIE_LIFETIME = 5
export const ZOMBIE_SEARCH_RADIUS = 8
export const ZOMBIE_FALL_DURATION = 0.8
const ATTACK_RANGE = 0.85
const ATTACK_INTERVAL = 1.2
const SPEED = 1.4
const BITE_DAMAGE = 3

export type ZombieState = {
  position: Point
  lifetime: number
  remaining: number
  cooldown: number
  phase: number
  avoidSide?: 1 | -1
}

export function zombieLifetime(roll: number) {
  return ZOMBIE_LIFETIME * (0.9 + 0.2 * roll)
}

export function zombieBiteReanimates(roll: number) {
  return roll < 0.5
}

export function zombieBite(health: number, random: () => number = Math.random) {
  return {
    damage: BITE_DAMAGE,
    reanimate: health <= BITE_DAMAGE ? zombieBiteReanimates(random()) : false,
  }
}

export function shouldReanimate(kind: NativeKind, infectionEnabled: boolean, reanimate: boolean) {
  return kind !== 'gold' && infectionEnabled && reanimate
}

export function zombieFallPose(elapsed: number) {
  const progress = Math.min(1, Math.max(0, elapsed / 0.55))
  const eased = progress * progress * (3 - 2 * progress)
  return { angle: eased * Math.PI / 2, finished: elapsed >= ZOMBIE_FALL_DURATION }
}

export function turnZombie(current: number, desired: number, targetDistance: number, dt: number) {
  if (targetDistance < 0.25) return current
  const delta = Math.atan2(Math.sin(desired - current), Math.cos(desired - current))
  const limit = 3 * dt
  return current + Math.max(-limit, Math.min(limit, delta))
}

export function advanceZombie(zombie: ZombieState, target: Point | undefined, dt: number, isClear: (start: Point, end: Point) => boolean, reducedMotion = false) {
  zombie.remaining -= dt
  zombie.cooldown = Math.max(0, zombie.cooldown - dt)
  if (zombie.remaining <= 0) return { expired: true, attack: false, moving: false, angle: 0 }
  if (!target) return { expired: false, attack: false, moving: false, angle: 0 }

  const dx = target.x - zombie.position.x
  const dz = target.z - zombie.position.z
  const distance = Math.hypot(dx, dz)
  let angle = Math.atan2(dx, dz)
  const age = zombie.lifetime - zombie.remaining
  const weave = reducedMotion ? 0 : Math.sin(age * 2.1 + zombie.phase) * 0.35 * Math.min(1, Math.max(0, (distance - ATTACK_RANGE) / 2))
  const pace = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(age * 1.5 + zombie.phase)
  const { step } = advanceTowards(distance, ATTACK_RANGE, SPEED * pace * dt)
  let moving = false
  if (zombie.avoidSide && isClear(zombie.position, target)) zombie.avoidSide = undefined
  if (step > 1e-6) {
    const side = zombie.avoidSide ?? (Math.sin(zombie.phase) < 0 ? -1 : 1)
    const offsets = zombie.avoidSide
      ? [side, side * 2, side * 3, side * 4, side * 5, -side, -side * 2, -side * 3, -side * 4, -side * 5]
      : [0, side, -side, side * 2, -side * 2, side * 3, -side * 3, side * 4, -side * 4, side * 5, -side * 5]
    for (const offset of offsets) {
      const direction = angle + (zombie.avoidSide ? 0 : weave) + offset * Math.PI / 6
      const next = { x: zombie.position.x + Math.sin(direction) * step, z: zombie.position.z + Math.cos(direction) * step }
      if (!isClear(zombie.position, next)) continue
      zombie.position.x = next.x
      zombie.position.z = next.z
      if (offset !== 0) zombie.avoidSide = offset > 0 ? 1 : -1
      angle = direction
      moving = true
      break
    }
  }
  const attack = zombie.cooldown === 0
    && Math.hypot(target.x - zombie.position.x, target.z - zombie.position.z) <= ATTACK_RANGE + 0.001
    && isClear(zombie.position, target)
  if (attack) zombie.cooldown = ATTACK_INTERVAL
  return { expired: false, attack, moving, angle }
}

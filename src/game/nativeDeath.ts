import { Quaternion, Vector3 } from 'three'
import type { NativeKind } from './nativeKinds'

export const NATIVE_FALL_DURATION = 0.55
export const NATIVE_DEATH_DURATION = 2.4

export const SKULL_ROLL_PATTERNS = [
  { direction: 0, distance: 0.55, decay: 2, bounce: 0.08, frequency: 11, rest: 'down', restHeight: 0.293 },
  { direction: -Math.PI / 4, distance: 0.75, decay: 2.3, bounce: 0.14, frequency: 10, rest: 'up', restHeight: 0.26 },
  { direction: Math.PI / 4, distance: 0.68, decay: 1.7, bounce: 0.05, frequency: 14, rest: 'side', restHeight: 0.34 },
] as const

const skullAxis = new Vector3()
const restRotations = {
  down: new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2),
  up: new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2),
  side: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2),
}

export function nativeDeathPose(elapsed: number) {
  const fall = Math.min(1, Math.max(0, elapsed / NATIVE_FALL_DURATION))
  const ease = 1 - (1 - fall) ** 2
  return {
    angle: ease * Math.PI / 2,
    bodyScale: 1 - Math.min(1, Math.max(0, (elapsed - 0.5) / 0.2)),
    skullVisible: elapsed >= NATIVE_FALL_DURATION,
    finished: elapsed >= NATIVE_DEATH_DURATION,
  }
}

export function nativeSkullRoll(elapsed: number, pattern: typeof SKULL_ROLL_PATTERNS[number]) {
  const roll = Math.max(0, elapsed - NATIVE_FALL_DURATION)
  const settle = Math.max(0, Math.min(1, (roll - 0.45) / 0.8))
  const easedSettle = settle * settle * (3 - 2 * settle)
  return {
    directionX: Math.sin(pattern.direction),
    directionZ: Math.cos(pattern.direction),
    distance: pattern.distance * (1 - Math.exp(-pattern.decay * roll)),
    height: pattern.bounce * Math.exp(-4 * roll) * Math.abs(Math.sin(roll * pattern.frequency)),
    settle: easedSettle,
    groundHeight: 0.34 + (pattern.restHeight - 0.34) * easedSettle,
  }
}

export function updateNativeSkullRotation(rotation: Quaternion, roll: ReturnType<typeof nativeSkullRoll>, pattern: typeof SKULL_ROLL_PATTERNS[number], radius: number) {
  rotation.setFromAxisAngle(skullAxis.set(roll.directionZ, 0, -roll.directionX), roll.distance / radius)
  rotation.slerp(restRotations[pattern.rest], roll.settle)
}

export function nativeSkullOffsets(kind: NativeKind): readonly number[] {
  return kind === 'three-head' ? [-0.48, 0, 0.48] : [0]
}

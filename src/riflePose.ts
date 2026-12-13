import { AnimationClip, Quaternion, QuaternionKeyframeTrack, Vector3, type Object3D } from 'three'

const armAxis = new Vector3(0, 1, 0)
const rightArm = new Quaternion().setFromUnitVectors(armAxis, new Vector3(-0.39, -0.26, 0.35).normalize())
const leftArm = new Quaternion().setFromUnitVectors(armAxis, new Vector3(0.38, -0.26, 0.35).normalize())
const rifleOrientation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)

export function mountAlienRifle(arm: Object3D, rifle: Object3D) {
  rifle.scale.setScalar(0.4)
  rifle.quaternion.copy(rightArm).invert().multiply(rifleOrientation)
  const gripOffset = new Vector3(0, -0.18, 0.18).multiplyScalar(rifle.scale.x).applyQuaternion(rifle.quaternion)
  rifle.position.set(0, 0.58, 0).sub(gripOffset)
  arm.add(rifle)
}

export function createRifleClips(idle: AnimationClip, walk: AnimationClip) {
  function makeClip(name: string, source: AnimationClip, fire: boolean) {
    const times = fire ? [0, 0.06, 0.15, 0.3, 0.5] : [0, source.duration]
    const armTrack = (name: string, base: Quaternion) => {
      const kick = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.2).multiply(base)
      const values = (fire ? [base, kick, kick, base, base] : [base, base]).flatMap((q) => q.toArray())
      return new QuaternionKeyframeTrack(`${name}.quaternion`, times, values)
    }
    return new AnimationClip(name, fire ? 0.5 : source.duration, [
      ...source.tracks.filter((track) => track.name !== 'ArmL.quaternion' && track.name !== 'ArmR.quaternion'),
      armTrack('ArmL', leftArm),
      armTrack('ArmR', rightArm),
    ])
  }
  return [
    makeClip('Alien_Rifle_Idle', idle, false),
    makeClip('Alien_Rifle_Walk', walk, false),
    makeClip('Alien_Rifle_Fire', idle, true),
  ]
}

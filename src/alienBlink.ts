import { AnimationClip, Float32BufferAttribute, Mesh, NumberKeyframeTrack, type Object3D } from 'three'

export function createAlienBlink(model: Object3D, original: AnimationClip) {
  const eyes = ['Alien_Eye', 'Alien_Eye001'].map((name) => {
    const eye = model.getObjectByName(name)
    if (!(eye instanceof Mesh) || !eye.geometry.getAttribute('position') || eye.geometry.morphAttributes.position?.length) {
      throw new Error(`エイリアンの目 ${name} が不正です`)
    }
    return eye
  })

  for (const eye of eyes) {
    const geometry = eye.geometry
    const position = geometry.getAttribute('position')
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i < position.count; i++) {
      minY = Math.min(minY, position.getY(i))
      maxY = Math.max(maxY, position.getY(i))
    }
    if (!Number.isFinite(minY) || maxY <= minY) throw new Error(`エイリアンの目 ${eye.name} の形が不正です`)
    const centerY = (minY + maxY) / 2
    const delta = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) delta[i * 3 + 1] = (centerY - position.getY(i)) * 0.94
    geometry.morphAttributes.position = [new Float32BufferAttribute(delta, 3)]
    geometry.morphTargetsRelative = true
    eye.updateMorphTargets()
  }

  for (const name of ['Alien_Lower_Lid0', 'Alien_Lower_Lid1']) {
    const lid = model.getObjectByName(name)
    if (lid) lid.visible = false
  }

  const duration = original.duration
  const times = [0, duration * 0.75, duration * 0.79, duration * 0.81, duration * 0.85, duration]
  return new AnimationClip(original.name, duration, eyes.map((eye) =>
    new NumberKeyframeTrack(`${eye.name}.morphTargetInfluences[0]`, times, [0, 0, 1, 1, 0, 0]),
  ))
}

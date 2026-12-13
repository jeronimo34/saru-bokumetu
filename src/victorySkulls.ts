import type { Object3D } from 'three'

export function updateVictorySkullTransform(skull: Object3D, index: number, elapsed: number, width: number, height: number) {
  const motionTime = elapsed * 1.8
  const phase = (index * 0.173 + motionTime * (0.055 + index % 3 * 0.008)) % 1
  const x = ((index * 0.618) % 1 - 0.5) * (width + 0.3)
  const y = 1.6 + ((index * 0.754877666) % 1 - 0.5) * height * 0.9
  const scale = 0.45 + (index % 3) * 0.1

  if (index % 4 < 2) {
    skull.position.set(x, 1.6 + height / 2 + 0.6 - phase * (height + 1.2), -1.4)
  } else if (index % 4 === 2) {
    const direction = (Math.floor(index / 4) + index) % 2 === 0 ? 1 : -1
    skull.position.set(direction * (width / 2 + 0.6) * (1 - 2 * phase), y, -0.5)
  } else {
    const direction = Math.floor(index / 4) % 2 === 0 ? 1 : -1
    skull.position.set(x * 0.45 + direction * (width / 2 + 0.6) * (1 - 2 * phase),
      1.6 + height / 2 + 0.6 - phase * (height + 1.2), -0.5)
  }

  skull.rotation.set(motionTime * (0.8 + index % 3 * 0.2) + index, motionTime * 0.7 + index * 2, motionTime * 0.9 + index)
  skull.scale.setScalar(scale)
  skull.updateMatrix()
}

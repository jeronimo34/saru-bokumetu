import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { createExplosionEffect } from './explosionEffect'

const DURATION = 1.05
export const SATELLITE_IMPACT_TIME = 0.06
const clamp = (value: number) => Math.max(0, Math.min(1, value))

function glow(color: number) {
  return new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false })
}

export function createSatelliteEffect(center: Vector3, radius = 8) {
  const object = new Group()
  object.name = 'satellite-strike'
  object.position.set(center.x, 0.12, center.z)

  const beamLayers = [
    { radius: 0.72, color: 0x16a8de, opacity: 0.2 },
    { radius: 0.3, color: 0x2adbf2, opacity: 0.7 },
    { radius: 0.1, color: 0xffffff, opacity: 1 },
  ].map(({ radius, color, opacity }, index) => {
    const mesh = new Mesh(new CylinderGeometry(radius, radius, 45, 12, 1, true), glow(color))
    mesh.name = index === 2 ? 'satellite-beam-core' : 'satellite-beam-glow'
    mesh.position.y = 22.5
    object.add(mesh)
    return { mesh, opacity }
  })

  const explosion = createExplosionEffect(radius, 'satellite')
  object.add(explosion.object)

  function update(elapsed: number) {
    const time = Math.max(0, elapsed)
    const beamStrength = clamp(time / SATELLITE_IMPACT_TIME) * clamp((0.58 - time) / 0.22)
    for (const { mesh, opacity } of beamLayers) {
      mesh.material.opacity = opacity * beamStrength
      const pulse = 1 + 0.08 * Math.sin(time * 16)
      mesh.scale.set(pulse, 1, pulse)
    }

    explosion.update(time - SATELLITE_IMPACT_TIME)
  }

  update(0)
  return { object, duration: DURATION, update }
}

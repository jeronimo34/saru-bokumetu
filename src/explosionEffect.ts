import { Group, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry } from 'three'

const clamp = (value: number) => Math.max(0, Math.min(1, value))

export const GUN_SHAKE_STRENGTH = 0.0015
export const GUN_SHAKE_DURATION = 0.14
export const DRONE_SHAKE_STRENGTH = 0.006

export function createCameraShake() {
  const shakes: { elapsed: number; strength: number; duration: number }[] = []
  const maximum = 0.012

  function trigger(strength: number, delay = 0, duration = 0.4) {
    shakes.push({ elapsed: -delay, strength, duration })
  }

  function update(dt: number, reducedMotion: boolean) {
    if (reducedMotion) {
      shakes.length = 0
      return { x: 0, y: 0 }
    }
    let x = 0
    let y = 0
    for (let i = shakes.length - 1; i >= 0; i--) {
      const shake = shakes[i]
      shake.elapsed += dt
      if (shake.elapsed >= shake.duration) {
        shakes.splice(i, 1)
      } else if (shake.elapsed >= 0) {
        const amplitude = shake.strength * (1 - shake.elapsed / shake.duration) ** 2
        x += Math.sin(shake.elapsed * 71) * amplitude
        y += Math.cos(shake.elapsed * 57) * amplitude
      }
    }
    return {
      x: Math.max(-maximum, Math.min(maximum, x)),
      y: Math.max(-maximum, Math.min(maximum, y)),
    }
  }

  return { trigger, update }
}

function glow(color: number) {
  return new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false })
}

export function createExplosionEffect(radius: number, name: string) {
  const object = new Group()
  object.name = name
  object.scale.setScalar(radius / 8)

  const shockwave = new Mesh(new RingGeometry(0.9, 1, 48), glow(0x18b9dd))
  shockwave.name = `${name}-shockwave`
  shockwave.rotation.x = -Math.PI / 2
  shockwave.position.y = 0.05
  object.add(shockwave)

  const innerRing = new Mesh(new RingGeometry(0.82, 1, 40), glow(0xff8a1f))
  innerRing.rotation.x = -Math.PI / 2
  innerRing.position.y = 0.08
  object.add(innerRing)

  const fireball = new Mesh(new SphereGeometry(1, 16, 10), glow(0xf55c19))
  fireball.name = `${name}-fireball`
  object.add(fireball)
  const flash = new Mesh(new SphereGeometry(1, 16, 10), glow(0xfff3bc))
  object.add(flash)

  const flames = Array.from({ length: 6 }, (_, index) => {
    const mesh = new Mesh(new SphereGeometry(1, 10, 7), glow(index % 2 ? 0xffa52f : 0xe94c16))
    object.add(mesh)
    return { mesh, angle: index * Math.PI * 2 / 6 }
  })

  const sparks = Array.from({ length: 12 }, (_, index) => {
    const mesh = new Mesh(new SphereGeometry(1, 6, 4), glow(index % 3 === 0 ? 0x9feeff : 0xffc15d))
    object.add(mesh)
    return { mesh, angle: index * Math.PI * 2 / 12, speed: 0.75 + (index % 4) * 0.12 }
  })

  function update(elapsed: number) {
    const blast = clamp(elapsed / 0.85)
    const expansion = 1 - (1 - blast) ** 2
    shockwave.scale.setScalar(0.25 + expansion * 7.75)
    shockwave.material.opacity = elapsed >= 0 ? 0.8 * (1 - blast) : 0

    const inner = clamp((elapsed - 0.04) / 0.6)
    innerRing.scale.setScalar(0.2 + (1 - (1 - inner) ** 2) * 5)
    innerRing.material.opacity = elapsed >= 0.04 ? 0.85 * (1 - inner) : 0

    const fire = clamp(elapsed / 0.7)
    const fireSize = 0.3 + 2.3 * (1 - (1 - fire) ** 2)
    fireball.scale.set(fireSize, fireSize * 0.7, fireSize)
    fireball.position.y = 0.3 + fireSize * 0.45
    fireball.material.opacity = elapsed >= 0 ? 0.7 * (1 - fire) ** 1.1 : 0
    flash.scale.setScalar(0.35 + fire * 1.2)
    flash.position.y = 0.7
    flash.material.opacity = elapsed >= 0 ? 0.85 * (1 - clamp(fire * 2.3)) : 0

    for (const { mesh, angle } of flames) {
      const distance = 0.4 + fire * 1.7
      mesh.position.set(Math.sin(angle) * distance, 0.5 + fire * 1.8, Math.cos(angle) * distance)
      mesh.scale.setScalar(0.25 + Math.sin(fire * Math.PI) * 0.85)
      mesh.material.opacity = elapsed >= 0 ? 0.65 * (1 - fire) : 0
    }

    const spark = clamp((elapsed - 0.02) / 0.75)
    for (const { mesh, angle, speed } of sparks) {
      const distance = (0.4 + spark * 6) * speed
      mesh.position.set(Math.sin(angle) * distance, 0.3 + Math.sin(spark * Math.PI) * (1.5 + speed), Math.cos(angle) * distance)
      mesh.scale.set(0.09, 0.24 * (1 - spark) + 0.06, 0.09)
      mesh.material.opacity = elapsed >= 0.02 ? 0.9 * (1 - spark) : 0
    }
  }

  update(-1)
  return { object, duration: 0.99, update }
}

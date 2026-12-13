import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { AnimationMixer, Box3, Group, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

async function loadModel(name) {
  const buffer = await readFile(new URL(`../public/models/${name}.glb`, import.meta.url))
  const data = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
  return new Promise((resolve, reject) => new GLTFLoader().parse(data, '', resolve, reject))
}

test('rifle shots originate at the animated muzzle for the player and clone', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { rifleMuzzlePosition } = await server.ssrLoadModule('/src/gunfire.ts')
    const { createRifleClips, mountAlienRifle } = await server.ssrLoadModule('/src/riflePose.ts')
    const [alienAsset, rifleAsset] = await Promise.all([loadModel('alien'), loadModel('ak5')])
    const alien = alienAsset.scene
    const bounds = new Box3().setFromObject(alien)
    const center = bounds.getCenter(new Vector3())
    const scale = 1.8 / bounds.getSize(new Vector3()).y
    alien.scale.setScalar(scale)
    alien.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
    const rifle = rifleAsset.scene
    mountAlienRifle(alien.getObjectByName('ArmR'), rifle)
    const player = new Group()
    player.position.set(3, 0.1, -7)
    player.rotation.y = Math.PI / 3
    player.add(alien)
    const mixer = new AnimationMixer(alien)
    const clips = createRifleClips(
      alienAsset.animations.find((clip) => clip.name === 'Alien_Idle'),
      alienAsset.animations.find((clip) => clip.name === 'Alien_Walk'),
    )
    mixer.clipAction(clips[0]).play()
    mixer.update(0.2)
    for (const actor of [player, clone(player)]) {
      const weapon = actor.getObjectByName('Rifle_muzzle_flash').parent
      const origin = rifleMuzzlePosition(weapon)
      const expected = actor.getObjectByName('Rifle_muzzle_flash').getWorldPosition(new Vector3())
      const barrel = actor.getObjectByName('Muzzle').getWorldPosition(new Vector3())
      const receiver = actor.getObjectByName('Receiver').getWorldPosition(new Vector3())
      const grip = actor.getObjectByName('Grip').getWorldPosition(new Vector3())
      const rightHand = actor.getObjectByName('ArmR').localToWorld(new Vector3(0, 0.58, 0))
      const leftHand = actor.getObjectByName('ArmL').localToWorld(new Vector3(0, 0.58, 0))
      const forward = new Vector3(Math.sin(actor.rotation.y), 0, Math.cos(actor.rotation.y))
      assert.ok(origin.distanceTo(expected) < 1e-6)
      assert.ok(origin.distanceTo(receiver) > barrel.distanceTo(receiver))
      assert.ok(origin.clone().sub(receiver).dot(forward) > 0.2)
      assert.ok(rightHand.distanceTo(grip) < 0.01)
      assert.ok(leftHand.distanceTo(receiver) < 0.25)
      actor.position.x += 5
      assert.ok(Math.abs(rifleMuzzlePosition(weapon).x - origin.x - 5) < 1e-6)
    }
  } finally {
    await server.close()
  }
})

test('rifle pose holds during movement and recoils without changing the original animations', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { createRifleClips, mountAlienRifle } = await server.ssrLoadModule('/src/riflePose.ts')
    const [alien, weapon] = await Promise.all([loadModel('alien'), loadModel('ak5')])
    const idle = alien.animations.find((clip) => clip.name === 'Alien_Idle')
    const walk = alien.animations.find((clip) => clip.name === 'Alien_Walk')
    const originalArm = idle.tracks.find((track) => track.name === 'ArmR.quaternion').values.slice()
    const clips = createRifleClips(idle, walk)
    assert.deepEqual(idle.tracks.find((track) => track.name === 'ArmR.quaternion').values, originalArm)
    mountAlienRifle(alien.scene.getObjectByName('ArmR'), weapon.scene)
    const mixer = new AnimationMixer(alien.scene)
    const arm = alien.scene.getObjectByName('ArmR')
    const positions = []
    for (const clip of clips) {
      const action = mixer.clipAction(clip).play()
      mixer.setTime(0)
      const resting = arm.quaternion.clone()
      mixer.setTime(clip.name === 'Alien_Rifle_Fire' ? 0.1 : clip.duration / 2)
      if (clip.name === 'Alien_Rifle_Fire') assert.ok(arm.quaternion.angleTo(resting) > 0.15)
      else assert.ok(arm.quaternion.angleTo(resting) < 0.001)
      positions.push(resting)
      action.stop()
    }
    assert.ok(positions[0].angleTo(positions[1]) < 0.001)
    assert.ok(positions[0].angleTo(positions[2]) < 0.001)
  } finally {
    await server.close()
  }
})

test('drone shots originate at the forward barrel tip after turning', async () => {
  const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
  try {
    const { droneMuzzlePosition } = await server.ssrLoadModule('/src/gunfire.ts')
    const model = (await loadModel('drone-gunner')).scene
    model.scale.setScalar(0.55)
    model.position.y = 0.65
    model.rotation.y = Math.PI
    const drone = new Group()
    drone.add(model)
    for (const angle of [0, Math.PI / 2, Math.PI]) {
      drone.rotation.y = angle
      const tip = drone.getObjectByName('Gunner_barrel_tip').getWorldPosition(new Vector3())
      const origin = droneMuzzlePosition(drone)
      const forward = new Vector3(Math.sin(angle), 0, Math.cos(angle))
      assert.ok(origin.clone().sub(tip).dot(forward) > 0.015)
    }
  } finally {
    await server.close()
  }
})

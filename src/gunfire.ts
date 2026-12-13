import { Object3D, Vector3 } from 'three'

export function rifleMuzzlePosition(rifle: Object3D) {
  const muzzle = rifle.getObjectByName('Rifle_muzzle_flash')
  if (!muzzle) throw new Error('AK5の銃口が見つかりません')
  return muzzle.getWorldPosition(new Vector3())
}

export function droneMuzzlePosition(drone: Object3D) {
  const barrel = drone.getObjectByName('Gunner_barrel_tip')
  if (!barrel) throw new Error('銃付きドローンの銃口が見つかりません')
  return barrel.localToWorld(new Vector3(0, -0.03, 0))
}

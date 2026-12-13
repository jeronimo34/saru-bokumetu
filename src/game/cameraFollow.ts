import { Vector3 } from 'three'

export function updateCameraFollow(
  cameraPosition: Vector3,
  cameraTarget: Vector3,
  followedPosition: Vector3,
  playerPosition: Vector3,
  delta: Vector3,
  frameTime: number,
  reducedMotion: boolean,
) {
  const amount = reducedMotion ? 1 : 1 - Math.exp(-5 * frameTime)
  delta.subVectors(playerPosition, followedPosition).multiplyScalar(amount)
  followedPosition.add(delta)
  cameraPosition.add(delta)
  cameraTarget.add(delta)
}

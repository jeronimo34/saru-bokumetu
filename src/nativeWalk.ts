import {
  AnimationMixer,
  Float32BufferAttribute,
  Mesh,
  SkinnedMesh,
  Vector3,
  type AnimationClip,
  type Material,
  type Object3D,
} from 'three'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'

type WalkPoses = { first: Float32BufferAttribute; second: Float32BufferAttribute } | undefined

export function sampleNativeWalk(model: Object3D, clip: AnimationClip): WalkPoses[] {
  const clone = cloneSkeleton(model)
  const mixer = new AnimationMixer(clone)
  mixer.clipAction(clip).play()

  function sample(time: number) {
    mixer.setTime(time)
    clone.updateMatrixWorld(true)
    const poses: Float32Array[] = []
    const vertex = new Vector3()
    clone.traverse((child) => {
      if (!(child instanceof Mesh)) return
      const positions = child.geometry.getAttribute('position')
      const values = new Float32Array(positions.count * 3)
      if (child instanceof SkinnedMesh) child.skeleton.update()
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i)
        if (child instanceof SkinnedMesh) child.applyBoneTransform(i, vertex)
        vertex.applyMatrix4(child.matrixWorld).toArray(values, i * 3)
      }
      poses.push(values)
    })
    return poses
  }

  const first = sample(clip.duration * 0.25)
  const second = sample(clip.duration * 0.75)
  mixer.stopAllAction()
  mixer.uncacheRoot(clone)
  return first.map((values, i) => {
    if (!values.some((value, j) => Math.abs(value - second[i][j]) > 0.00001)) return undefined
    return {
      first: new Float32BufferAttribute(values, 3),
      second: new Float32BufferAttribute(second[i], 3),
    }
  })
}

export function nativeWalkBlend(moving: boolean, reducedMotion: boolean, elapsed: number, phase: number, duration: number) {
  return moving && !reducedMotion ? (1 + Math.sin(elapsed * Math.PI * 2 / duration + phase)) / 2 : -1
}

export function createWalkMaterial(material: Material) {
  const result = material.clone()
  result.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 walkFirst;\nattribute vec3 walkSecond;\nattribute float walkBlend;')
      .replace('#include <begin_vertex>', 'vec3 transformed = walkBlend < 0.0 ? position : mix(walkFirst, walkSecond, walkBlend);')
  }
  return result
}

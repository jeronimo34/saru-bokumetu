import { AnimationClip, Bone, SkinnedMesh, type Object3D } from 'three'

export function prepareAlienKnife(model: Object3D, knife: Object3D, clips: AnimationClip[]) {
  const bone = model.getObjectByName('Knife')
  if (!(knife instanceof SkinnedMesh) || !(bone instanceof Bone) || !knife.skeleton.bones.includes(bone)) {
    throw new Error('ナイフのボーンが不正です')
  }
  bone.scale.setScalar(1.8)
  return clips.map((clip) => new AnimationClip(
    clip.name,
    clip.duration,
    clip.tracks.filter((track) => track.name !== 'Knife.scale'),
    clip.blendMode,
  ))
}

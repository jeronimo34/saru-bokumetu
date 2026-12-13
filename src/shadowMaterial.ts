import { MeshBasicMaterial, NotEqualStencilFunc, ReplaceStencilOp } from 'three'

export function createShadowMaterial(color: number, opacity: number) {
  return new MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: NotEqualStencilFunc,
    stencilFuncMask: 1,
    stencilWriteMask: 1,
    stencilZPass: ReplaceStencilOp,
  })
}

import { useEffect, useRef, useState } from 'react'
import {
  AmbientLight,
  AnimationMixer,
  Box3,
  CatmullRomCurve3,
  DirectionalLight,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type AnimationAction,
  type Material,
  Object3D,
} from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { INITIAL_POPULATION } from './game/data'
import { fmt, fmtTime } from './game/format'
import { createToonGradient, setMaterialToon } from './toonMaterial'
import { updateVictorySkullTransform } from './victorySkulls'
import { createAlienBlink } from './alienBlink'

function disposeModels(object: Object3D) {
  const geometries = new Set<Mesh['geometry']>()
  const materials = new Set<Material>()
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return
    if (child instanceof InstancedMesh) child.dispose()
    geometries.add(child.geometry)
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) materials.add(material)
  })
  for (const geometry of geometries) geometry.dispose()
  for (const material of materials) material.dispose()
}

function normalizeModel(model: Object3D, height: number) {
  const bounds = new Box3().setFromObject(model)
  const size = bounds.getSize(new Vector3())
  if (!Number.isFinite(size.y) || size.y <= 0) throw new Error('モデルの高さが不正です')
  const center = bounds.getCenter(new Vector3())
  const scale = height / size.y
  model.scale.setScalar(scale)
  model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
}

export default function VictoryScreen({ time, onClose, onRestart }: { time: number; onClose?: () => void; onRestart: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const actionRef = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const isPreview = !!onClose

  useEffect(() => {
    if (ready) actionRef.current?.focus()
  }, [ready, isPreview])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const element = container
    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true })
    } catch (reason) {
      console.error('クリア演出を開始できませんでした', reason)
      const timer = window.setTimeout(() => {
        setError('3D演出を表示できませんでした。')
        setReady(true)
      }, 0)
      return () => window.clearTimeout(timer)
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    element.appendChild(renderer.domElement)
    const scene = new Scene()
    scene.add(new AmbientLight(0xffffff, 2))
    const light = new DirectionalLight(0xffffff, 2)
    light.position.set(-4, 8, 8)
    scene.add(light)
    const camera = new OrthographicCamera()
    camera.position.set(0, 1.6, 12)
    camera.lookAt(0, 1.6, 0)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const loader = new GLTFLoader()
    const gradient = createToonGradient()
    const mixers: AnimationMixer[] = []
    const dancers: Group[] = []
    const skulls: InstancedMesh[] = []
    const skullTransform = new Object3D()
    const skullCount = 128
    const dancerPositions: { x: number; y: number; z: number; scale: number; bottom?: boolean }[] = [
      { x: -3.2, y: 0.1, z: -0.5, scale: 0.9 },
      { x: -2.25, y: 1.05, z: -1.3, scale: 0.72 },
      { x: -1.25, y: 1.55, z: -2, scale: 0.64 },
      { x: 1.25, y: 1.55, z: -2, scale: 0.64 },
      { x: 2.25, y: 1.05, z: -1.3, scale: 0.72 },
      { x: 3.2, y: 0.1, z: -0.5, scale: 0.9 },
      { x: -2.45, y: -0.65, z: 0.6, scale: 0.9 },
      { x: 2.45, y: -0.65, z: 0.6, scale: 0.9 },
      { x: -3.8, y: 1.4, z: -2.4, scale: 0.6 },
      { x: -0.65, y: 2.05, z: -2.4, scale: 0.56 },
      { x: 0.65, y: 2.05, z: -2.4, scale: 0.56 },
      { x: 3.8, y: 1.4, z: -2.4, scale: 0.6 },
      { x: -3.8, y: 0, z: 1.2, scale: 1.1, bottom: true },
      { x: -2.3, y: 0, z: 1.2, scale: 1.1, bottom: true },
      { x: -0.8, y: 0, z: 1.2, scale: 1.1, bottom: true },
      { x: 0.8, y: 0, z: 1.2, scale: 1.1, bottom: true },
      { x: 2.3, y: 0, z: 1.2, scale: 1.1, bottom: true },
      { x: 3.8, y: 0, z: 1.2, scale: 1.1, bottom: true },
    ]
    let alien: Group | undefined
    let alienBlink: AnimationAction | undefined
    let width = 8
    let height = 6.8
    let disposed = false
    let animationFrame = 0
    let last = 0
    let elapsed = 0
    let pendingModels = 3
    let revealed = false

    function resize() {
      const pixelWidth = Math.max(1, element.clientWidth)
      const pixelHeight = Math.max(1, element.clientHeight)
      const aspect = pixelWidth / pixelHeight
      height = Math.max(6.8, 6.8 / aspect)
      width = height * aspect
      camera.left = -width / 2
      camera.right = width / 2
      camera.top = height / 2
      camera.bottom = -height / 2
      camera.updateProjectionMatrix()
      renderer.setSize(pixelWidth, pixelHeight)
      const spacing = Math.min(1, width / 9)
      dancers.forEach((dancer, index) => {
        dancer.position.x = dancerPositions[index].x * spacing
        if (dancerPositions[index].bottom) dancer.position.y = 1.6 - height / 2 - dancerPositions[index].scale * 0.55
      })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()

    function reportError(label: string, reason: unknown) {
      if (disposed) return
      console.error(`${label}を読み込めませんでした`, reason)
      setError('一部の3D演出を表示できませんでした。')
    }

    function load(file: string, setup: (gltf: GLTF) => void) {
      loader.load(`${import.meta.env.BASE_URL}models/${file}`, (gltf) => {
        if (disposed) {
          disposeModels(gltf.scene)
          return
        }
        try {
          setup(gltf)
        } catch (reason) {
          disposeModels(gltf.scene)
          reportError(file, reason)
        }
        pendingModels--
      }, undefined, (reason) => {
        if (disposed) return
        reportError(file, reason)
        pendingModels--
      })
    }

    load('alien.glb', (gltf) => {
      const head = gltf.scene.getObjectByName('Head')
      const idle = gltf.animations.find((clip) => clip.name === 'Alien_Idle')
      const blink = gltf.animations.find((clip) => clip.name === 'Alien_Blink')
      if (!head || !idle || !blink) throw new Error('エイリアンの頭またはアニメーションがありません')
      const eyeBlink = createAlienBlink(gltf.scene, blink)
      setMaterialToon(gltf.scene, gradient)
      gltf.scene.traverse((object) => {
        if (object.name.startsWith('Alien_Knife')) object.visible = false
      })
      const smile = new CatmullRomCurve3([
        new Vector3(-0.17, 0.16, 0.35),
        new Vector3(-0.09, 0.09, 0.39),
        new Vector3(0, 0.07, 0.40),
        new Vector3(0.09, 0.09, 0.39),
        new Vector3(0.17, 0.16, 0.35),
      ])
      head.add(new Mesh(new TubeGeometry(smile, 20, 0.018, 6, false), new MeshBasicMaterial({ color: 0x26373b })))
      normalizeModel(gltf.scene, 3)
      alien = new Group()
      alien.add(gltf.scene)
      scene.add(alien)
      const mixer = new AnimationMixer(gltf.scene)
      mixer.clipAction(idle).play()
      alienBlink = mixer.clipAction(eyeBlink).play()
      mixers.push(mixer)
    })

    load('native-victory-dance.glb', (gltf) => {
      const dance = gltf.animations.find((clip) => clip.name === 'Native_Dance')
      if (!dance) throw new Error('猿のダンスアニメーションがありません')
      setMaterialToon(gltf.scene, gradient)
      normalizeModel(gltf.scene, 1.55)
      for (let i = 0; i < dancerPositions.length; i++) {
        const dancer = new Group()
        const model = i === 0 ? gltf.scene : cloneSkeleton(gltf.scene)
        dancer.add(model)
        dancer.position.set(0, dancerPositions[i].y, dancerPositions[i].z)
        dancer.scale.setScalar(dancerPositions[i].scale)
        scene.add(dancer)
        dancers.push(dancer)
        const mixer = new AnimationMixer(model)
        const action = mixer.clipAction(dance).play()
        action.time = i * dance.duration / dancerPositions.length
        mixers.push(mixer)
      }
      resize()
    })

    load('native-death.glb', (gltf) => {
      const template = gltf.scene.getObjectByName('Native_Skull_Rig')
      if (!template) throw new Error('頭蓋骨のモデルがありません')
      setMaterialToon(template, gradient)
      template.updateWorldMatrix(true, true)
      const inverse = new Matrix4().copy(template.matrixWorld).invert()
      const sourceGeometries = new Set<Mesh['geometry']>()
      template.traverse((child) => {
        if (!(child instanceof Mesh)) return
        sourceGeometries.add(child.geometry)
        const geometry = child.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inverse, child.matrixWorld))
        const mesh = new InstancedMesh(geometry, child.material, skullCount)
        mesh.frustumCulled = false
        if (skulls.length) mesh.instanceMatrix = skulls[0].instanceMatrix
        else mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        scene.add(mesh)
        skulls.push(mesh)
      })
      if (!skulls.length) throw new Error('頭蓋骨のメッシュがありません')
      for (const geometry of sourceGeometries) geometry.dispose()
    })

    function animate(now: number) {
      if (disposed) return
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0
      last = now
      if (reducedMotion.matches) {
        alienBlink?.stop()
      } else {
        if (alienBlink && !alienBlink.isRunning()) alienBlink.reset().play()
        elapsed += dt
        for (const mixer of mixers) mixer.update(dt)
      }
      if (alien) {
        alien.position.y = 0.75 + (reducedMotion.matches ? 0 : Math.sin(elapsed * 2.4) * 0.08)
        alien.rotation.z = reducedMotion.matches ? 0 : Math.sin(elapsed * 1.8) * 0.045
      }
      for (let index = 0; index < skullCount && skulls.length; index++) {
        updateVictorySkullTransform(skullTransform, index, elapsed, width, height)
        skulls[0].setMatrixAt(index, skullTransform.matrix)
      }
      if (skulls.length) skulls[0].instanceMatrix.needsUpdate = true
      renderer.render(scene, camera)
      if (!revealed && pendingModels === 0) {
        revealed = true
        setReady(true)
      }
      animationFrame = window.requestAnimationFrame(animate)
    }
    animationFrame = window.requestAnimationFrame(animate)

    return () => {
      disposed = true
      window.cancelAnimationFrame(animationFrame)
      observer.disconnect()
      for (const mixer of mixers) {
        mixer.stopAllAction()
        mixer.uncacheRoot(mixer.getRoot())
      }
      disposeModels(scene)
      gradient.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return (
    <>
      {!ready && <div className="victory-loading" role="status">クリア演出を準備中…</div>}
      <div className={`victory-overlay${ready ? ' is-ready' : ''}`} role="dialog" aria-modal="true" aria-labelledby="victory-title" aria-hidden={!ready} inert={!ready}>
        <svg width="0" height="0" aria-hidden="true">
          <filter id="victory-ripple-distortion" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="3" result="noise">
              <animate attributeName="baseFrequency" values="0.008 0.012; 0.012 0.008; 0.008 0.012" dur="10s" repeatCount="indefinite" />
            </feTurbulence>
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="26" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
        <div className="victory-ripples" aria-hidden="true" />
        <div className="victory-scene" ref={containerRef} aria-hidden="true" />
        <div className="victory-heading">
          <p>MISSION COMPLETE</p>
          <h2 id="victory-title">殲滅完了！！</h2>
        </div>
        <div className="victory-result">
          <p>現地生物 {fmt(INITIAL_POPULATION).replace(/\.0+(?=\D|$)/, '')} 体をすべて排除した。</p>
          <p>所要時間: {fmtTime(time)}</p>
          {error && <p role="status">{error}</p>}
          <div className="victory-actions">
            {onClose && <button type="button" ref={actionRef} onClick={onClose}>プレビューを閉じる</button>}
            <button type="button" ref={isPreview ? undefined : actionRef} onClick={() => {
              if (window.confirm('セーブデータを消して最初からやり直しますか？')) onRestart()
            }}>はじめから</button>
          </div>
        </div>
      </div>
    </>
  )
}

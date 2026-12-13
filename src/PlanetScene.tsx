import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  AmbientLight,
  AdditiveBlending,
  AnimationMixer,
  Box3,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  EdgesGeometry,
  Frustum,
  GridHelper,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LoopOnce,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  SkinnedMesh,
  Sphere,
  SphereGeometry,
  Vector3,
  Vector2,
  WebGLRenderer,
  type AnimationAction,
  type AnimationClip,
  type BufferGeometry,
  type Material,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { CSS3DObject, CSS3DRenderer, CSS3DSprite } from 'three/addons/renderers/CSS3DRenderer.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import { agentCount, currentWeapon, MAX_BANANAS, nativeSpawnLimit, satelliteStats } from './game/data'
import { advanceNativeSpawns, getUpgradeLevel, WORLD_GRID, type GameState } from './game/engine'
import { separateAgents } from './game/agentSeparation'
import { prepareAlienKnife } from './alienKnife'
import { createDamageMeter } from './game/damageMeter'
import { updateCameraFollow } from './game/cameraFollow'
import { advanceTowards, nativeSpawnPosition, nearestOpenCell, pointInSector, pointIsClear, segmentIsClear, type Obstacle } from './game/navigation'
import { chooseNativeKind, isNativeInvulnerable, NATIVE_KINDS, type NativeKind } from './game/nativeKinds'
import { createGoldNative } from './goldNative'
import { NATIVE_DEATH_DURATION, nativeDeathPose, nativeSkullOffsets, nativeSkullRoll, SKULL_ROLL_PATTERNS, updateNativeSkullRotation } from './game/nativeDeath'
import { advanceZombie, shouldReanimate, turnZombie, zombieBite, zombieFallPose, zombieLifetime, ZOMBIE_SEARCH_RADIUS, type ZombieState } from './game/zombies'
import { createBloodstains } from './bloodstains'
import { createCameraShake, createExplosionEffect, DRONE_SHAKE_STRENGTH, GUN_SHAKE_DURATION, GUN_SHAKE_STRENGTH } from './explosionEffect'
import { droneMuzzlePosition, rifleMuzzlePosition } from './gunfire'
import { createRifleClips, mountAlienRifle } from './riflePose'
import { createSatelliteEffect, SATELLITE_IMPACT_TIME } from './satelliteEffect'
import { createShadowMaterial } from './shadowMaterial'
import { createWalkMaterial, nativeWalkBlend, sampleNativeWalk } from './nativeWalk'
import { createToonGradient, setMaterialToon } from './toonMaterial'
import { createAlienBlink } from './alienBlink'

export type CameraMode = 'free' | 'follow' | 'fps'

type Props = {
  state: GameState
  upgradeAvailable: boolean
  hologramOpen: boolean
  centerCameraRequest: number
  cameraMode: CameraMode
  onMove: (dx: number, dz: number) => void
  onDefeat: (source: string, kind: NativeKind) => void
  onDpsChange: (dps: number) => void
  onOpenHologram: () => void
  onCloseHologram: () => void
  onShipReady: (ready: boolean) => void
  children: ReactNode
}

type SceneUpdate = () => void

const CELL = 1.5
const MAX_NATIVE_INSTANCES = nativeSpawnLimit(MAX_BANANAS)
const MAX_DETAILED_NATIVES = 8
const worldX = (x: number) => x * CELL
const worldZ = (z: number) => z * CELL
const nativeWorldBounds = { minX: worldX(WORLD_GRID.minX), maxX: worldX(WORLD_GRID.maxX), minZ: worldZ(WORLD_GRID.minZ), maxZ: worldZ(WORLD_GRID.maxZ) }

const colors = {
  sand: 0xd4d5a9,
  path: 0xe8d5aa,
}

function disposeObject(object: Object3D) {
  object.traverse((child) => {
    if (!(child instanceof Mesh)) return
    child.geometry.dispose()
    const materials = Array.isArray(child.material) ? child.material : [child.material]
    materials.forEach((material) => material.dispose())
  })
}

function toon(color: number) {
  return new MeshToonMaterial({ color })
}

function addMesh(group: Group, geometry: ConstructorParameters<typeof Mesh>[0], material: ConstructorParameters<typeof Mesh>[1], x: number, y: number, z: number) {
  const mesh = new Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

export default function PlanetScene({ state, upgradeAvailable, hologramOpen, centerCameraRequest, cameraMode, onMove, onDefeat, onDpsChange, onOpenHologram, onCloseHologram, onShipReady, children }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const updateRef = useRef<SceneUpdate | null>(null)
  const centerCameraRef = useRef<(() => void) | null>(null)
  const latestRef = useRef({ state, upgradeAvailable, hologramOpen, cameraMode, onMove, onDefeat, onDpsChange, onOpenHologram, onCloseHologram, onShipReady })
  const [hologramElement] = useState(() => {
    const element = document.createElement('div')
    element.className = 'hologram-surface'
    return element
  })
  const [mobileMenu, setMobileMenu] = useState(() => window.matchMedia('(max-width: 700px), (pointer: coarse)').matches)
  const [error, setError] = useState('')
  const worldKey = `${state.world.player.x},${state.world.player.z}`

  useEffect(() => {
    const query = window.matchMedia('(max-width: 700px), (pointer: coarse)')
    const update = () => setMobileMenu(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    latestRef.current = { state, upgradeAvailable, hologramOpen, cameraMode, onMove, onDefeat, onDpsChange, onOpenHologram, onCloseHologram, onShipReady }
  }, [state, upgradeAvailable, hologramOpen, cameraMode, onMove, onDefeat, onDpsChange, onOpenHologram, onCloseHologram, onShipReady])

  useEffect(() => {
    updateRef.current?.()
  }, [worldKey])

  useEffect(() => {
    if (centerCameraRequest > 0) centerCameraRef.current?.()
  }, [centerCameraRequest])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const element = container

    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, stencil: true })
    } catch (reason) {
      console.error('3D表示を初期化できませんでした', reason)
      const timer = window.setTimeout(() => setError('3D表示を開始できませんでした。'), 0)
      return () => window.clearTimeout(timer)
    }
    if (!renderer.getContext().getContextAttributes()?.stencil) {
      console.warn('ステンシルバッファが利用できないため、影が重なる場合があります。')
    }

    const scene = new Scene()
    const camera = new OrthographicCamera()
    const fpsCamera = new PerspectiveCamera(65, 1, 0.05, 20000)
    camera.position.set(22, 24, 24)
    camera.lookAt(0, 0, 0)
    scene.add(new AmbientLight(0xffffff, 2))
    const light = new DirectionalLight(0xffffff, 2.2)
    light.position.set(-12, 20, 10)
    scene.add(light)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(new Color('#69878c'), 0)
    renderer.domElement.setAttribute('aria-hidden', 'true')
    container.appendChild(renderer.domElement)
    const cssRenderer = new CSS3DRenderer()
    cssRenderer.domElement.className = 'hologram-renderer'
    container.appendChild(cssRenderer.domElement)
    const hologram = new CSS3DObject(hologramElement)
    hologram.visible = false
    const markerElement = document.createElement('div')
    markerElement.className = 'ship-upgrade-marker'
    markerElement.textContent = '!'
    markerElement.setAttribute('aria-hidden', 'true')
    const shipUpgradeMarker = new CSS3DSprite(markerElement)
    markerElement.style.pointerEvents = 'none'
    shipUpgradeMarker.position.set(0, 3.5, 0)
    shipUpgradeMarker.scale.setScalar(0.025)
    shipUpgradeMarker.visible = false
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.enablePan = true
    controls.screenSpacePanning = false
    controls.panSpeed = 0.75
    controls.rotateSpeed = 0.65
    controls.zoomSpeed = 0.8
    controls.minZoom = 0.55
    controls.maxZoom = 3.5
    controls.minPolarAngle = Math.PI * 0.18
    controls.maxPolarAngle = Math.PI * 0.48
    controls.target.set(0, 0, 0)
    controls.update()
    const cameraDistance = camera.position.distanceTo(controls.target)
    const cameraOffset = new Vector3()
    const unshakenCameraPosition = new Vector3()
    const cameraShake = createCameraShake()

    const gradient = createToonGradient()

    const ground = new Group()
    const gridCells = WORLD_GRID.maxX - WORLD_GRID.minX + 1
    const mapSize = gridCells * CELL
    const grid = new GridHelper(mapSize, gridCells, 0x7b9b8c, 0x9eb9a6)
    grid.position.y = 0.08
    ground.add(grid)
    const backdrop = addMesh(ground, new PlaneGeometry(20000, 20000), toon(colors.sand), 0, -0.04, 0)
    backdrop.rotation.x = -Math.PI / 2
    const base = addMesh(ground, new PlaneGeometry(mapSize, mapSize), toon(colors.sand), 0, -0.02, 0)
    base.rotation.x = -Math.PI / 2
    base.userData.kind = 'ground'
    const path = addMesh(ground, new PlaneGeometry(mapSize, 3), toon(colors.path), 0, 0.01, 3)
    path.rotation.x = -Math.PI / 2
    scene.add(ground)
    const bloodstains = createBloodstains(mapSize)
    scene.add(bloodstains.object)

    const hoverIndicator = new Group()
    const hoverGeometry = new PlaneGeometry(CELL * 0.94, CELL * 0.94)
    const hoverFill = new Mesh(hoverGeometry, new MeshBasicMaterial({ color: 0x75fff1, transparent: true, opacity: 0.38, depthWrite: false, side: DoubleSide }))
    const hoverBorder = new LineSegments(new EdgesGeometry(hoverGeometry), new LineBasicMaterial({ color: 0xc6fffa, transparent: true, opacity: 0.9, depthWrite: false }))
    hoverFill.rotation.x = hoverBorder.rotation.x = -Math.PI / 2
    hoverBorder.position.y = 0.002
    hoverIndicator.add(hoverFill, hoverBorder)
    hoverIndicator.position.y = 0.11
    hoverIndicator.visible = false
    scene.add(hoverIndicator)

    const player = new Group()
    const natives = new Group()
    const nativeDeaths = new Group()
    const scenery = new Group()
    player.position.set(worldX(latestRef.current.state.world.player.x), 0.1, worldZ(latestRef.current.state.world.player.z))
    const target = player.position.clone()
    // Keep the contact position while the logical position is snapped to a grid cell.
    let heldCell: { x: number; z: number } | undefined
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    scene.add(player, natives, nativeDeaths, scenery)

    let model: Object3D | undefined
    let nativeModel: Object3D | undefined
    let nativeDeathModel: Object3D | undefined
    let skullTemplate: Object3D | undefined
    let nativeScale = 1
    let sceneryModel: Object3D | undefined
    let shipGroup: Group | undefined
    let shipModel: Object3D | undefined
    let projection: Group | undefined
    const decorations: { group: Group; x: number; z: number; radiusX: number; radiusZ: number; obstacle?: Obstacle; sway?: Object3D; phase: number; strength: number }[] = []
    const smoke: { puff: Mesh; material: MeshBasicMaterial; phase: number }[] = []
    let nativeObstacles: Obstacle[] = []
    let obstacleRevision = 0
    const obstacleCells = new Map<string, Obstacle[]>()
    const obstacleCellSize = 8
    let warnedNoSpace = false
    let nativeSpawnElapsed = 0
    let nativeAnimations: AnimationClip[] = []
    let pursued: Group | undefined
    let pursuitIsAutomatic = false
    const nativeRingGeometry = new RingGeometry(0.55, 0.65, 24)
    const nativeRingMaterial = new MeshBasicMaterial({ color: 0xffd66d, transparent: true, opacity: 0.9 })
    const nativeShadowGeometry = new RingGeometry(0, 0.48, 24)
    const nativeShadowMaterial = createShadowMaterial(0x384d43, 0.3)
    const selectionRing = new Mesh(nativeRingGeometry, nativeRingMaterial)
    selectionRing.rotation.x = -Math.PI / 2
    selectionRing.position.y = 0.02
    const nativeShadows = new InstancedMesh(nativeShadowGeometry, nativeShadowMaterial, MAX_NATIVE_INSTANCES)
    nativeShadows.count = 0
    nativeShadows.frustumCulled = false
    nativeShadows.instanceMatrix.setUsage(DynamicDrawUsage)
    scene.add(nativeShadows)
    const nativePickGeometry = new SphereGeometry(0.75, 8, 6)
    nativePickGeometry.translate(0, 0.65, 0)
    const nativePickMaterial = new MeshBasicMaterial()
    const nativePick = new InstancedMesh(nativePickGeometry, nativePickMaterial, MAX_NATIVE_INSTANCES)
    nativePick.count = 0
    nativePick.boundingSphere = new Sphere(new Vector3(), 200)
    const nativeInstances: InstancedMesh[] = []
    const specialPickGeometry = new SphereGeometry(1.25, 8, 6)
    specialPickGeometry.translate(0, 0.7, 0)
    type SpecialKind = Exclude<NativeKind, 'normal'>
    type SpecialAsset = { model: Object3D; animations: AnimationClip[]; instances: InstancedMesh[]; walkBlend: InstancedBufferAttribute; walkDuration: number; pick: InstancedMesh; visible: Group[] }
    const specialAssets = new Map<SpecialKind, SpecialAsset>()
    const nativeWalkBlendAttribute = new InstancedBufferAttribute(new Float32Array(MAX_NATIVE_INSTANCES), 1)
    let nativeWalkDuration = 1
    const walkMaterials = new Map<Material, Material>()
    type ZombieRender = { instances: InstancedMesh[]; geometries: BufferGeometry[]; walkBlend: InstancedBufferAttribute; capacity: number }
    const zombieRenders = new Map<NativeKind, ZombieRender>()
    let zombieShadows: InstancedMesh | undefined
    let zombieShadowCapacity = 0
    const zombieMaterials = {
      body: new MeshToonMaterial({ color: 0x777d7a, gradientMap: gradient }),
      light: new MeshToonMaterial({ color: 0xb0b6b2, gradientMap: gradient }),
      dark: new MeshToonMaterial({ color: 0x414844, gradientMap: gradient }),
      eye: new MeshToonMaterial({ color: 0xe22532, gradientMap: gradient }),
      pupil: new MeshToonMaterial({ color: 0x78050b, gradientMap: gradient }),
    }
    function zombieMaterial(name: string) {
      name = name.replaceAll('_', ' ')
      if (name.includes('Eye White')) return zombieMaterials.eye
      if (name.includes('Pupil')) return zombieMaterials.pupil
      if (name.includes('Face') || name.includes('Muzzle') || name.includes('Inner Ear')) return zombieMaterials.light
      if (name.includes('Brow') || name.includes('Nose') || name.includes('Nostril') || name.includes('Smile') || name.includes('Foot')) return zombieMaterials.dark
      return zombieMaterials.body
    }
    const visibleFarNatives: Group[] = []
    const sparkleShape = new Shape()
    sparkleShape.moveTo(0, 1)
    sparkleShape.lineTo(0.13, 0.13)
    sparkleShape.lineTo(1, 0)
    sparkleShape.lineTo(0.13, -0.13)
    sparkleShape.lineTo(0, -1)
    sparkleShape.lineTo(-0.13, -0.13)
    sparkleShape.lineTo(-1, 0)
    sparkleShape.lineTo(-0.13, 0.13)
    sparkleShape.closePath()
    const goldSparkles = new InstancedMesh(
      new ShapeGeometry(sparkleShape),
      new MeshBasicMaterial({ color: 0xffe890, transparent: true, opacity: 0.9, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }),
      MAX_NATIVE_INSTANCES * 3,
    )
    goldSparkles.count = 0
    goldSparkles.frustumCulled = false
    goldSparkles.instanceMatrix.setUsage(DynamicDrawUsage)
    scene.add(goldSparkles)
    const glowCanvas = document.createElement('canvas')
    glowCanvas.width = glowCanvas.height = 64
    const glowContext = glowCanvas.getContext('2d')
    if (!glowContext) throw new Error('金の猿の発光テクスチャを初期化できませんでした')
    const glowGradient = glowContext.createRadialGradient(32, 32, 0, 32, 32, 32)
    glowGradient.addColorStop(0, 'rgba(255, 222, 90, 0.6)')
    glowGradient.addColorStop(1, 'rgba(255, 180, 0, 0)')
    glowContext.fillStyle = glowGradient
    glowContext.fillRect(0, 0, 64, 64)
    const glowTexture = new CanvasTexture(glowCanvas)
    const goldGlow = new InstancedMesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ map: glowTexture, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }),
      MAX_NATIVE_INSTANCES,
    )
    goldGlow.count = 0
    goldGlow.frustumCulled = false
    goldGlow.instanceMatrix.setUsage(DynamicDrawUsage)
    scene.add(goldGlow)
    const nativeFrustum = new Frustum()
    const nativeProjection = new Matrix4()
    const nativeSphere = new Sphere(new Vector3(), 1.5)
    const instanceTransform = new Object3D()
    let lodElapsed = 0
    const nativeAppearanceDuration = 0.7
    const nativeMovementInterval = 0.12
    const alienShadowGeometry = new RingGeometry(0, 0.58, 28)
    const alienShadowMaterial = createShadowMaterial(0x273f38, 0.34)
    const droneShadowMaterial = createShadowMaterial(0x273f38, 0.44)
    const alienShadow = new Mesh(alienShadowGeometry, alienShadowMaterial)
    alienShadow.rotation.x = -Math.PI / 2
    alienShadow.position.y = 0.012
    player.add(alienShadow)
    type NativeDetail = {
      spawnVisual: Group
      mixer: AnimationMixer
      actions: Map<string, AnimationAction>
      currentAction?: AnimationAction
      blinkAction?: AnimationAction
    }
    type NativeData = {
      kind: NativeKind
      destination: Vector3
      wait: number
      pathRevision: number
      spawnElapsed: number
      spawnedAt: number
      movementElapsed: number
      size: number
      health: number
      walkPhase: number
      detail?: NativeDetail
      moving: boolean
    }
    const nativeData = new Map<Group, NativeData>()
    type ZombieData = NativeData & ZombieState & { target?: Group; searchTime: number; walkHold: number; fallElapsed?: number }
    const zombies = new Group()
    scene.add(zombies)
    const zombieData = new Map<Group, ZombieData>()
    const zombieModels = new Map<NativeKind, Object3D>()
    let zombieLodElapsed = 0
    const nativeBuckets = new Map<string, Group[]>()
    const nativeBucketSize = 4
    const deaths = new Map<Group, { body: Group; skulls: { object: Object3D; offset: number; pattern: typeof SKULL_ROLL_PATTERNS[number] }[]; elapsed: number }>()
    const damageMeter = createDamageMeter()
    let damageMeterActive = false
    let nextDpsUpdate = 0
    let alien: Object3D | undefined
    let knife: Object3D | undefined
    let mixer: AnimationMixer | undefined
    let blinkAction: AnimationAction | undefined
    const actions = new Map<string, AnimationAction>()
    let currentAction: AnimationAction | undefined
    let attacking = false
    let attackRequested = false
    let attackCooldown = 0
    let gunCooldown = 0
    let satelliteCooldown = 0
    type DroneKind = 'meleeDrone' | 'gunDrone' | 'suicideDrone'
    type CloneAnimation = {
      idle: AnimationAction
      walk: AnimationAction
      blink: AnimationAction
      attack: AnimationAction
      current: AnimationAction
      attacking: boolean
      rifleMixer: AnimationMixer
      rifleFire: AnimationAction
      rifle: Object3D
      materials: MeshToonMaterial[]
    }
    type Agent = { object: Group; cooldown: number; mixer?: AnimationMixer; action?: AnimationAction; launch?: AnimationAction; respawn: number; clone?: CloneAnimation; shadow?: Mesh }
    type AgentKind = 'clone' | DroneKind
    const agents = new Map<AgentKind, Agent[]>()
    const droneAssets = new Map<DroneKind, { model: Object3D; clips: AnimationClip[] }>()
    let rifle: Object3D | undefined
    let rifleMixer: AnimationMixer | undefined
    let rifleFire: AnimationAction | undefined
    const effects: { object: Object3D; remaining: number; duration?: number; update?: (elapsed: number) => void }[] = []
    let disposed = false
    let animationFrame = 0
    const focusTarget = new Vector3()
    const hologramUp = new Vector3()
    const focusZoom = 3.2
    type CameraView = { position: Vector3; target: Vector3; zoom: number }
    let previousView: CameraView | undefined
    let transition: { from: CameraView; to: CameraView; elapsed: number; opening: boolean } | undefined
    let showingHologram = false
    let activeMode: CameraMode = 'free'
    let fpsYaw = 0
    let fpsPitch = 0
    const followedPosition = player.position.clone()
    const hologramPlayerPosition = player.position.clone()
    const followDelta = new Vector3()
    const fpsLookTarget = new Vector3()

    function renderCamera() {
      return activeMode === 'fps' && !latestRef.current.hologramOpen && !showingHologram && !transition ? fpsCamera : camera
    }

    function viewFocus() {
      return renderCamera() === fpsCamera ? player.position : controls.target
    }

    function updateFpsCamera() {
      fpsCamera.position.copy(player.position)
      fpsCamera.position.y += 1.45
      const horizontal = Math.cos(fpsPitch)
      fpsLookTarget.set(Math.sin(fpsYaw) * horizontal, Math.sin(fpsPitch), Math.cos(fpsYaw) * horizontal)
      fpsCamera.lookAt(fpsLookTarget.add(fpsCamera.position))
      fpsCamera.updateMatrixWorld()
    }

    function changeCameraMode(mode: CameraMode) {
      if (mode === activeMode) return
      if (mode === 'follow') {
        followedPosition.copy(previousView?.target ?? controls.target)
      } else if (mode === 'fps') {
        fpsYaw = player.rotation.y
        fpsPitch = 0
      }
      activeMode = mode
      controls.enabled = mode !== 'fps' && !showingHologram && !transition
      updateFpsCamera()
    }

    function updateNativeAppearance(data: NativeData, dt: number, applyVisual = true) {
      data.spawnElapsed = reducedMotion.matches ? nativeAppearanceDuration : Math.min(nativeAppearanceDuration, data.spawnElapsed + dt)
      if (!applyVisual || !data.detail) return
      const progress = data.spawnElapsed / nativeAppearanceDuration
      const eased = 1 - (1 - progress) ** 2
      data.detail.spawnVisual.scale.setScalar(0.1 + 0.9 * eased)
      data.detail.spawnVisual.position.y = -0.35 * (1 - eased)
    }

    function updateNativeAnimation(data: NativeData, dt: number) {
      const detail = data.detail
      if (!detail) return
      if (reducedMotion.matches) {
        const idle = detail.actions.get('Native_Idle')
        if (idle && detail.currentAction !== idle) {
          detail.currentAction?.stop()
          detail.currentAction = idle.reset().play()
        }
        detail.blinkAction?.stop()
        detail.mixer.setTime(0)
        return
      }
      if (detail.blinkAction && !detail.blinkAction.isRunning()) detail.blinkAction.reset().play()
      const next = detail.actions.get(data.moving ? 'Native_Walk' : 'Native_Idle')
      if (next && detail.currentAction !== next) {
        detail.currentAction?.fadeOut(0.12)
        next.reset().fadeIn(0.12).play()
        detail.currentAction = next
      }
      detail.mixer.update(dt)
    }

    function removeNativeDetail(native: Group, data: NativeData) {
      if (!data.detail) return
      data.detail.mixer.stopAllAction()
      data.detail.mixer.uncacheRoot(data.detail.mixer.getRoot())
      native.remove(data.detail.spawnVisual)
      data.detail = undefined
    }

    function addNativeDetail(native: Group, data: NativeData, template = data.kind === 'normal' ? nativeModel : specialAssets.get(data.kind)?.model) {
      if (!template || data.detail) return
      const modelClone = cloneSkeleton(template)
      const spawnVisual = new Group()
      spawnVisual.add(modelClone)
      native.add(spawnVisual)
      const nativeMixer = new AnimationMixer(modelClone)
      const nativeActions = new Map<string, AnimationAction>()
      const clips = data.kind === 'normal' ? nativeAnimations : specialAssets.get(data.kind)!.animations
      for (const clip of clips) {
        if (clip.name === 'Native_Idle' || clip.name === 'Native_Walk' || clip.name === 'Native_Blink') {
          nativeActions.set(clip.name, nativeMixer.clipAction(clip))
        }
      }
      data.detail = {
        spawnVisual,
        mixer: nativeMixer,
        actions: nativeActions,
        currentAction: nativeActions.get('Native_Idle')?.reset().play(),
        blinkAction: nativeActions.get('Native_Blink')?.reset().play(),
      }
      updateNativeAppearance(data, 0)
    }

    function walkMaterial(material: Material) {
      let result = walkMaterials.get(material)
      if (!result) {
        result = createWalkMaterial(material)
        walkMaterials.set(material, result)
      }
      return result
    }

    function createNativeInstances(model: Object3D, clip: AnimationClip, instances: InstancedMesh[], pick: InstancedMesh, walkBlend: InstancedBufferAttribute) {
      const poses = sampleNativeWalk(model, clip)
      let meshIndex = 0
      walkBlend.setUsage(DynamicDrawUsage)
      model.updateMatrixWorld(true)
      model.traverse((child) => {
        if (!(child instanceof Mesh)) return
        const pose = poses[meshIndex++]
        const geometry = child.geometry.clone()
        if (child instanceof SkinnedMesh) {
          child.skeleton.update()
          const positions = geometry.getAttribute('position')
          const vertex = new Vector3()
          for (let i = 0; i < positions.count; i++) {
            vertex.fromBufferAttribute(positions, i)
            child.applyBoneTransform(i, vertex)
            positions.setXYZ(i, vertex.x, vertex.y, vertex.z)
          }
          positions.needsUpdate = true
          geometry.deleteAttribute('skinIndex')
          geometry.deleteAttribute('skinWeight')
          geometry.computeVertexNormals()
        }
        geometry.applyMatrix4(child.matrixWorld)
        if (pose) {
          geometry.setAttribute('walkFirst', pose.first)
          geometry.setAttribute('walkSecond', pose.second)
          geometry.setAttribute('walkBlend', walkBlend)
        }
        const material = pose
          ? Array.isArray(child.material) ? child.material.map(walkMaterial) : walkMaterial(child.material)
          : child.material
        const instance = new InstancedMesh(geometry, material, MAX_NATIVE_INSTANCES)
        instance.name = child.name
        instance.count = 0
        instance.frustumCulled = false
        if (instances.length) instance.instanceMatrix = instances[0].instanceMatrix
        else instance.instanceMatrix.setUsage(DynamicDrawUsage)
        instances.push(instance)
        scene.add(instance)
      })
      if (instances.length) pick.instanceMatrix = instances[0].instanceMatrix
    }

    function updateNativeInstances(dt: number) {
      if (!nativeInstances.length) return
      const viewCamera = renderCamera()
      viewCamera.updateMatrixWorld()
      nativeProjection.multiplyMatrices(viewCamera.projectionMatrix, viewCamera.matrixWorldInverse)
      nativeFrustum.setFromProjectionMatrix(nativeProjection)
      const focus = viewFocus()
      const visible: { native: Group; data: NativeData; distance: number }[] = []
      for (const [native, data] of nativeData) {
        if (!native.visible) continue
        nativeSphere.center.copy(native.position).y += 0.7 * data.size
        nativeSphere.radius = 1.5 * data.size
        if (!nativeFrustum.intersectsSphere(nativeSphere)) continue
        visible.push({ native, data, distance: native.position.distanceToSquared(focus) })
      }
      lodElapsed -= dt
      if (lodElapsed <= 0) {
        visible.sort((a, b) => a.distance - b.distance)
        const detailed = new Set(visible.slice(0, MAX_DETAILED_NATIVES).map(({ native }) => native))
        for (const [native, data] of nativeData) {
          if (detailed.has(native)) addNativeDetail(native, data)
          else removeNativeDetail(native, data)
        }
        lodElapsed = 0.25
      }
      visibleFarNatives.length = 0
      for (const asset of specialAssets.values()) asset.visible.length = 0
      let shadowCount = 0
      let sparkleCount = 0
      let glowCount = 0
      for (const { native, data } of visible) {
        if (data.detail) {
          updateNativeAppearance(data, 0)
          updateNativeAnimation(data, dt)
        }
        const progress = data.spawnElapsed / nativeAppearanceDuration
        const eased = 1 - (1 - progress) ** 2
        if (data.kind === 'gold') {
          instanceTransform.position.copy(native.position)
          instanceTransform.position.y += data.size
          instanceTransform.quaternion.copy(viewCamera.quaternion)
          instanceTransform.scale.setScalar(data.size * eased * 2.8)
          instanceTransform.updateMatrix()
          goldGlow.setMatrixAt(glowCount++, instanceTransform.matrix)
          for (let i = 0; i < 3; i++) {
            const phase = (reducedMotion.matches ? 0 : elapsed * 1.8) + data.walkPhase + i * Math.PI * 2 / 3
            instanceTransform.position.set(
              native.position.x + Math.cos(phase) * data.size * 0.8,
              native.position.y + (0.8 + Math.sin(phase * 1.3) * 0.55) * data.size,
              native.position.z + Math.sin(phase) * data.size * 0.8,
            )
            instanceTransform.quaternion.copy(viewCamera.quaternion)
            instanceTransform.scale.setScalar(data.size * eased * (0.22 + 0.18 * (0.5 + 0.5 * Math.sin(phase * 2))))
            instanceTransform.updateMatrix()
            goldSparkles.setMatrixAt(sparkleCount++, instanceTransform.matrix)
          }
        }
        if (!data.detail) {
          const asset = data.kind === 'normal' ? undefined : specialAssets.get(data.kind)
          if (data.kind !== 'normal' && !asset) throw new Error(`Missing native model: ${data.kind}`)
          const instances = asset?.instances ?? nativeInstances
          const walkBlend = asset?.walkBlend ?? nativeWalkBlendAttribute
          const walkDuration = asset?.walkDuration ?? nativeWalkDuration
          const farNatives = asset?.visible ?? visibleFarNatives
          instanceTransform.position.copy(native.position)
          instanceTransform.position.y -= data.size * 0.35 * (1 - eased)
          instanceTransform.rotation.set(0, native.rotation.y, 0)
          instanceTransform.scale.setScalar(data.size * (0.1 + 0.9 * eased))
          instanceTransform.updateMatrix()
          instances[0].setMatrixAt(farNatives.length, instanceTransform.matrix)
          walkBlend.setX(farNatives.length, nativeWalkBlend(data.moving, reducedMotion.matches, elapsed, data.walkPhase, walkDuration))
          farNatives.push(native)
        }
        instanceTransform.position.copy(native.position)
        instanceTransform.position.y += 0.01
        instanceTransform.rotation.set(-Math.PI / 2, 0, 0)
        instanceTransform.scale.setScalar(data.size * eased)
        instanceTransform.updateMatrix()
        nativeShadows.setMatrixAt(shadowCount++, instanceTransform.matrix)
      }
      for (const mesh of nativeInstances) mesh.count = visibleFarNatives.length
      nativePick.count = visibleFarNatives.length
      nativeInstances[0].instanceMatrix.needsUpdate = true
      nativeWalkBlendAttribute.needsUpdate = true
      for (const asset of specialAssets.values()) {
        for (const mesh of asset.instances) mesh.count = asset.visible.length
        asset.pick.count = asset.visible.length
        asset.instances[0].instanceMatrix.needsUpdate = true
        asset.walkBlend.needsUpdate = true
      }
      nativeShadows.count = shadowCount
      nativeShadows.instanceMatrix.needsUpdate = true
      goldSparkles.count = sparkleCount
      goldSparkles.instanceMatrix.needsUpdate = true
      goldGlow.count = glowCount
      goldGlow.instanceMatrix.needsUpdate = true
    }

    function zombieTemplate(kind: NativeKind) {
      let model = zombieModels.get(kind)
      if (model) return model
      const source = kind === 'normal' ? nativeModel : specialAssets.get(kind)?.model
      if (!source) throw new Error(`Missing native model: ${kind}`)
      model = cloneSkeleton(source)
      model.traverse((child) => {
        if (child instanceof Mesh) child.material = zombieMaterial(child.name)
      })
      zombieModels.set(kind, model)
      return model
    }

    function ensureZombieCapacity(kind: NativeKind, count: number) {
      let render = zombieRenders.get(kind)
      if (render && count <= render.capacity) return render
      const sourceMeshes = kind === 'normal' ? nativeInstances : specialAssets.get(kind)?.instances
      if (!sourceMeshes?.length) throw new Error(`Missing native instances: ${kind}`)
      const capacity = Math.max(32, (render?.capacity ?? 0) * 2, count)
      if (render) {
        for (const mesh of render.instances) {
          scene.remove(mesh)
          mesh.dispose()
        }
      }
      const geometries = render?.geometries ?? sourceMeshes.map((source) =>
        source.geometry.getAttribute('walkFirst') ? source.geometry.clone() : source.geometry,
      )
      const walkBlend = new InstancedBufferAttribute(new Float32Array(capacity), 1)
      walkBlend.setUsage(DynamicDrawUsage)
      const instances: InstancedMesh[] = []
      for (let i = 0; i < sourceMeshes.length; i++) {
        const source = sourceMeshes[i]
        const geometry = geometries[i]
        const animated = !!geometry.getAttribute('walkFirst')
        if (animated) geometry.setAttribute('walkBlend', walkBlend)
        const material = zombieMaterial(source.name)
        const mesh = new InstancedMesh(geometry, animated ? walkMaterial(material) : material, capacity)
        mesh.count = 0
        mesh.frustumCulled = false
        if (instances.length) mesh.instanceMatrix = instances[0].instanceMatrix
        else mesh.instanceMatrix.setUsage(DynamicDrawUsage)
        scene.add(mesh)
        instances.push(mesh)
      }
      render = { instances, geometries, walkBlend, capacity }
      zombieRenders.set(kind, render)
      return render
    }

    function ensureZombieShadowCapacity(count: number) {
      if (count <= zombieShadowCapacity) return
      zombieShadowCapacity = Math.max(32, zombieShadowCapacity * 2, count)
      if (zombieShadows) {
        scene.remove(zombieShadows)
        zombieShadows.dispose()
      }
      zombieShadows = new InstancedMesh(nativeShadowGeometry, nativeShadowMaterial, zombieShadowCapacity)
      zombieShadows.count = 0
      zombieShadows.frustumCulled = false
      zombieShadows.instanceMatrix.setUsage(DynamicDrawUsage)
      scene.add(zombieShadows)
    }

    function updateZombieInstances(dt: number) {
      if (!nativeInstances.length || !nativeModel) return
      const focus = viewFocus()
      const visible: { zombie: Group; data: ZombieData; distance: number }[] = []
      for (const [zombie, data] of zombieData) {
        nativeSphere.center.copy(zombie.position).y += 0.7 * data.size
        nativeSphere.radius = 1.5 * data.size
        if (nativeFrustum.intersectsSphere(nativeSphere)) {
          visible.push({ zombie, data, distance: zombie.position.distanceToSquared(focus) })
        }
      }
      zombieLodElapsed -= dt
      if (zombieLodElapsed <= 0) {
        visible.sort((a, b) => a.distance - b.distance)
        const detailed = new Set(visible.slice(0, MAX_DETAILED_NATIVES).map(({ zombie }) => zombie))
        for (const [zombie, data] of zombieData) {
          if (detailed.has(zombie)) addNativeDetail(zombie, data, zombieTemplate(data.kind))
          else removeNativeDetail(zombie, data)
        }
        zombieLodElapsed = 0.25
      }
      const farCounts: Record<NativeKind, number> = { normal: 0, muscle: 0, 'three-head': 0, gold: 0 }
      for (const { data } of visible) if (!data.detail) farCounts[data.kind]++
      for (const kind of ['normal', 'muscle', 'three-head', 'gold'] as const) {
        const count = farCounts[kind]
        if (count) ensureZombieCapacity(kind, count)
      }
      ensureZombieShadowCapacity(visible.length)
      const farIndices: Record<NativeKind, number> = { normal: 0, muscle: 0, 'three-head': 0, gold: 0 }
      let shadowCount = 0
      for (const { zombie, data } of visible) {
        if (data.detail) {
          if (data.fallElapsed === undefined) updateNativeAnimation(data, dt)
          else data.detail.mixer.setTime(0)
        } else {
          const render = zombieRenders.get(data.kind)!
          const index = farIndices[data.kind]++
          const walkDuration = data.kind === 'normal' ? nativeWalkDuration : specialAssets.get(data.kind)!.walkDuration
          instanceTransform.position.copy(zombie.position)
          instanceTransform.rotation.set(zombie.rotation.x, zombie.rotation.y, 0, 'YXZ')
          instanceTransform.scale.setScalar(data.size)
          instanceTransform.updateMatrix()
          render.instances[0].setMatrixAt(index, instanceTransform.matrix)
          render.walkBlend.setX(index, nativeWalkBlend(data.moving && data.fallElapsed === undefined, reducedMotion.matches, elapsed, data.walkPhase, walkDuration))
        }
        instanceTransform.position.copy(zombie.position)
        instanceTransform.position.y = 0.11
        instanceTransform.rotation.set(-Math.PI / 2, 0, 0)
        instanceTransform.scale.setScalar(data.size)
        instanceTransform.updateMatrix()
        zombieShadows!.setMatrixAt(shadowCount++, instanceTransform.matrix)
      }
      for (const [kind, render] of zombieRenders) {
        for (const mesh of render.instances) mesh.count = farIndices[kind]
        render.instances[0].instanceMatrix.needsUpdate = true
        render.walkBlend.needsUpdate = true
      }
      if (zombieShadows) {
        zombieShadows.count = shadowCount
        zombieShadows.instanceMatrix.needsUpdate = true
      }
    }

    function currentView(): CameraView {
      return { position: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom }
    }

    function layoutHologram() {
      if (!shipGroup || !element.clientWidth || !element.clientHeight) return
      const scale = (camera.right - camera.left) / (focusZoom * element.clientWidth)
      const height = Math.min(520, Math.max(0, element.clientHeight - 160))
      hologramUp.set(0, 1, 0).applyQuaternion(hologram.quaternion)
      hologram.scale.setScalar(scale)
      hologram.position.set(0, 3.25, 0).addScaledVector(hologramUp, height * scale / 2)
      focusTarget.copy(shipGroup.position).add(hologram.position).addScaledVector(hologramUp, 50 * scale)
    }

    function cancelPursuit() {
      selectionRing.removeFromParent()
      pursued = undefined
      pursuitIsAutomatic = false
    }

    function pursue(native: Group, automatic = false) {
      cancelPursuit()
      pursued = native
      pursuitIsAutomatic = automatic
      native.add(selectionRing)
    }

    function obstacleKey(x: number, z: number) {
      return `${Math.floor(x / obstacleCellSize)},${Math.floor(z / obstacleCellSize)}`
    }

    function nativePointIsClear(point: { x: number; z: number }, clearance = 0) {
      if (!clearance) return pointIsClear(point, obstacleCells.get(obstacleKey(point.x, point.z)) ?? [])
      if (point.x < nativeWorldBounds.minX + clearance || point.x > nativeWorldBounds.maxX - clearance
        || point.z < nativeWorldBounds.minZ + clearance || point.z > nativeWorldBounds.maxZ - clearance) return false
      for (let x = Math.floor((point.x - clearance) / obstacleCellSize); x <= Math.floor((point.x + clearance) / obstacleCellSize); x++) {
        for (let z = Math.floor((point.z - clearance) / obstacleCellSize); z <= Math.floor((point.z + clearance) / obstacleCellSize); z++) {
          if (!pointIsClear(point, obstacleCells.get(`${x},${z}`) ?? [], clearance)) return false
        }
      }
      return true
    }

    function nativeSegmentIsClear(start: { x: number; z: number }, end: { x: number; z: number }, clearance = 0) {
      const candidates = new Set<Obstacle>()
      const minX = Math.floor((Math.min(start.x, end.x) - clearance) / obstacleCellSize)
      const maxX = Math.floor((Math.max(start.x, end.x) + clearance) / obstacleCellSize)
      const minZ = Math.floor((Math.min(start.z, end.z) - clearance) / obstacleCellSize)
      const maxZ = Math.floor((Math.max(start.z, end.z) + clearance) / obstacleCellSize)
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          for (const obstacle of obstacleCells.get(`${x},${z}`) ?? []) candidates.add(obstacle)
        }
      }
      return segmentIsClear(start, end, [...candidates], clearance)
    }

    function rebuildNativeBuckets() {
      nativeBuckets.clear()
      for (const native of nativeData.keys()) {
        if (!native.visible) continue
        const key = `${Math.floor(native.position.x / nativeBucketSize)},${Math.floor(native.position.z / nativeBucketSize)}`
        const bucket = nativeBuckets.get(key)
        if (bucket) bucket.push(native)
        else nativeBuckets.set(key, [native])
      }
    }

    function nearbyNatives(position: Vector3, radius: number) {
      const result: Group[] = []
      const minX = Math.floor((position.x - radius) / nativeBucketSize)
      const maxX = Math.floor((position.x + radius) / nativeBucketSize)
      const minZ = Math.floor((position.z - radius) / nativeBucketSize)
      const maxZ = Math.floor((position.z + radius) / nativeBucketSize)
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          const bucket = nativeBuckets.get(`${x},${z}`)
          if (bucket) result.push(...bucket)
        }
      }
      return result
    }

    function findNativePosition(origin: Vector3, nearPlayer: boolean, clearance: number) {
      for (let attempt = 0; attempt < 30; attempt++) {
        const point = nativeSpawnPosition(origin, nativeWorldBounds, nearPlayer)
        if (nativePointIsClear(point, clearance)) return new Vector3(point.x, 0.1, point.z)
      }
      const cell = nearestOpenCell(origin, WORLD_GRID, CELL, (x, z) => nativePointIsClear({ x: worldX(x), z: worldZ(z) }, clearance))
      return cell ? new Vector3(worldX(cell.x), 0.1, worldZ(cell.z)) : undefined
    }

    function chooseNativeDestination(native: Group, clearance: number) {
      for (let attempt = 0; attempt < 24; attempt++) {
        const angle = Math.random() * Math.PI * 2
        const distance = 2 + Math.random() * 4
        const x = native.position.x + Math.cos(angle) * distance
        const z = native.position.z + Math.sin(angle) * distance
        if (x < nativeWorldBounds.minX + clearance || x > nativeWorldBounds.maxX - clearance
          || z < nativeWorldBounds.minZ + clearance || z > nativeWorldBounds.maxZ - clearance) continue
        if (nativeSegmentIsClear(native.position, { x, z }, clearance)) return new Vector3(x, 0.1, z)
      }
      return undefined
    }

    function playNativeDeath(native: Group, data: NativeData) {
      const template = data.kind === 'normal' ? nativeModel : specialAssets.get(data.kind)?.model
      if (!template || !skullTemplate || native.position.distanceToSquared(viewFocus()) > 40 ** 2 || deaths.size >= 32) return
      const death = new Group()
      const body = new Group()
      body.add(cloneSkeleton(template))
      death.add(body)
      death.position.copy(native.position)
      death.rotation.y = native.rotation.y
      death.scale.setScalar(data.size)
      const firstPattern = Math.floor(Math.random() * SKULL_ROLL_PATTERNS.length)
      const skulls = nativeSkullOffsets(data.kind).map((offset, index) => {
        const skull = skullTemplate!.clone(true)
        skull.scale.setScalar(nativeScale * (offset === 0 ? 1 : 0.76))
        skull.position.set(offset, 0.34 * skull.scale.x, 1)
        skull.visible = false
        death.add(skull)
        return { object: skull, offset, pattern: SKULL_ROLL_PATTERNS[(firstPattern + index) % SKULL_ROLL_PATTERNS.length] }
      })
      nativeDeaths.add(death)
      deaths.set(death, { body, skulls, elapsed: 0 })
    }

    function defeatNative(native: Group, source: string, reanimate = true) {
      const data = nativeData.get(native)
      if (!data) return
      bloodstains.add(native.position, data.size, Math.random() * Math.PI * 2)
      if (pursued === native) cancelPursuit()
      removeNativeDetail(native, data)
      nativeData.delete(native)
      natives.remove(native)
      if (shouldReanimate(data.kind, !!latestRef.current.state.upgrades.bioweapon, reanimate)) {
        native.rotation.order = 'YXZ'
        const lifetime = zombieLifetime(Math.random())
        zombieData.set(native, {
          ...data,
          position: native.position,
          lifetime,
          remaining: lifetime,
          cooldown: 0,
          phase: Math.random() * Math.PI * 2,
          searchTime: 0,
          walkHold: 0,
          spawnElapsed: nativeAppearanceDuration,
          movementElapsed: 0,
          moving: false,
        })
        zombies.add(native)
      } else {
        playNativeDeath(native, data)
      }
      latestRef.current.onDefeat(source, data.kind)
    }

    function updateZombies(dt: number) {
      for (const [zombie, data] of [...zombieData]) {
        if (data.fallElapsed !== undefined) {
          data.fallElapsed += dt
          const fall = zombieFallPose(data.fallElapsed)
          if (fall.finished || reducedMotion.matches) {
            removeNativeDetail(zombie, data)
            zombieData.delete(zombie)
            zombies.remove(zombie)
          } else {
            zombie.rotation.x = fall.angle
            zombie.position.y = 0.1 + 0.2 * Math.sin(fall.angle)
          }
          continue
        }
        data.searchTime -= dt
        if (data.target && (!nativeData.has(data.target) || !data.target.visible
          || zombie.position.distanceToSquared(data.target.position) > ZOMBIE_SEARCH_RADIUS ** 2)) data.target = undefined
        if (!data.target && data.searchTime <= 0) {
          let closest = ZOMBIE_SEARCH_RADIUS ** 2
          for (const candidate of nearbyNatives(zombie.position, ZOMBIE_SEARCH_RADIUS)) {
            const candidateData = nativeData.get(candidate)
            if (!candidateData || !candidate.visible) continue
            const distance = zombie.position.distanceToSquared(candidate.position)
            if (distance <= closest) {
              closest = distance
              data.target = candidate
            }
          }
          data.searchTime = 0.3
        }
        const result = advanceZombie(data, data.target?.position, dt, (start, end) =>
          end.x >= nativeWorldBounds.minX && end.x <= nativeWorldBounds.maxX
          && end.z >= nativeWorldBounds.minZ && end.z <= nativeWorldBounds.maxZ
          && nativeSegmentIsClear(start, end),
          reducedMotion.matches,
        )
        if (result.expired) {
          if (reducedMotion.matches) {
            removeNativeDetail(zombie, data)
            zombieData.delete(zombie)
            zombies.remove(zombie)
          } else {
            data.fallElapsed = 0
            data.target = undefined
            data.moving = false
          }
          continue
        }
        data.walkHold = result.moving ? 0.15 : Math.max(0, data.walkHold - dt)
        data.moving = data.walkHold > 0
        if (data.target) zombie.rotation.y = turnZombie(zombie.rotation.y, result.angle, zombie.position.distanceTo(data.target.position), dt)
        if (result.attack && data.target) {
          const targetData = nativeData.get(data.target)
          if (targetData) {
            const bite = zombieBite(targetData.health)
            hitNative(data.target, bite.damage, 'infection', bite.reanimate)
          }
          if (!nativeData.has(data.target)) {
            data.target = undefined
            data.searchTime = 0
          }
        }
      }
    }

    function hitNative(native: Group, damage: number, source: string, reanimate = true) {
      const data = nativeData.get(native)
      if (!data) return
      const now = performance.now()
      if (isNativeInvulnerable(data.kind, data.spawnedAt, now)) return
      if (latestRef.current.state.debugMode) damageMeter.hit(now, data.health, damage)
      data.health -= damage
      if (data.health <= 0) defeatNative(native, source, reanimate)
    }

    function nearestNative(position: Vector3, maxDistance = Infinity, canTarget?: (native: Group) => boolean) {
      let result: Group | undefined
      let best = maxDistance ** 2
      for (const native of nativeData.keys()) {
        if (!native.visible || (canTarget && !canTarget(native))) continue
        const distance = native.position.distanceToSquared(position)
        if (distance <= best && (!result || distance < best)) {
          best = distance
          result = native
        }
      }
      return result
    }

    function showBeam(from: Vector3, to: Vector3, color: number) {
      if (reducedMotion.matches) return
      cameraShake.trigger(GUN_SHAKE_STRENGTH, 0, GUN_SHAKE_DURATION)
      const delta = to.clone().sub(from)
      const beam = new Mesh(new CylinderGeometry(0.035, 0.035, delta.length(), 6), new MeshBasicMaterial({ color }))
      beam.position.copy(from).add(to).multiplyScalar(0.5)
      beam.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize())
      scene.add(beam)
      effects.push({ object: beam, remaining: 0.15 })
    }

    function showDroneExplosion(center: Vector3) {
      if (reducedMotion.matches) return
      cameraShake.trigger(DRONE_SHAKE_STRENGTH)
      const effect = createExplosionEffect(4, 'drone-explosion')
      effect.object.position.set(center.x, 0.12, center.z)
      effect.update(0)
      scene.add(effect.object)
      effects.push({ ...effect, remaining: effect.duration })
    }

    function showSatelliteStrike(center: Vector3, radius: number) {
      if (reducedMotion.matches) return
      cameraShake.trigger(0.011, SATELLITE_IMPACT_TIME)
      const effect = createSatelliteEffect(center, radius)
      scene.add(effect.object)
      effects.push({ ...effect, remaining: effect.duration })
    }

    function createAgent(kind: AgentKind, index: number): Agent {
      const group = new Group()
      let agentMixer: AnimationMixer | undefined
      let action: AnimationAction | undefined
      let launch: AnimationAction | undefined
      let clone: CloneAnimation | undefined
      let shadow: Mesh | undefined
      if (kind === 'clone' && alien && knife && rifle && rifle.parent && rifleFire) {
        const alienClone = cloneSkeleton(alien)
        const arm = alienClone.getObjectByName('ArmR')!
        const clonedRifle = arm.children[rifle.parent.children.indexOf(rifle)]
        const clonedKnife = alienClone.getObjectByName(knife.name)!
        clonedKnife.visible = false
        clonedRifle.visible = true
        const grayMaterials = new Map<MeshToonMaterial, MeshToonMaterial>()
        alienClone.traverse((child) => {
          if (!(child instanceof Mesh)) return
          let ancestor: Object3D | null = child
          while (ancestor && ancestor !== clonedRifle) ancestor = ancestor.parent
          if (ancestor === clonedRifle) return
          const convert = (material: MeshToonMaterial) => {
            let gray = grayMaterials.get(material)
            if (!gray) {
              gray = material.clone()
              const brightness = material.color.r * 0.2126 + material.color.g * 0.7152 + material.color.b * 0.0722
              gray.color.setRGB(brightness, brightness, brightness)
              grayMaterials.set(material, gray)
            }
            return gray
          }
          const materials = Array.isArray(child.material) ? child.material : [child.material]
          const recolored = materials.map((material) => material instanceof MeshToonMaterial ? convert(material) : material)
          child.material = Array.isArray(child.material) ? recolored : recolored[0]
        })
        group.add(alienClone)
        agentMixer = new AnimationMixer(alienClone)
        const idle = agentMixer.clipAction(actions.get('Alien_Rifle_Idle')!.getClip())
        const walk = agentMixer.clipAction(actions.get('Alien_Rifle_Walk')!.getClip())
        const blink = agentMixer.clipAction(actions.get('Alien_Blink')!.getClip())
        const attack = agentMixer.clipAction(actions.get('Alien_Rifle_Fire')!.getClip()).setLoop(LoopOnce, 1)
        const cloneRifleMixer = new AnimationMixer(clonedRifle)
        clone = {
          idle, walk, blink, attack, current: idle.reset().play(), attacking: false,
          rifleMixer: cloneRifleMixer,
          rifleFire: cloneRifleMixer.clipAction(rifleFire.getClip()).setLoop(LoopOnce, 1),
          rifle: clonedRifle,
          materials: [...grayMaterials.values()],
        }
        blink.reset().play()
        const cloneAnimation = clone
        agentMixer.addEventListener('finished', (event) => {
          if (event.action === cloneAnimation.attack) cloneAnimation.attacking = false
        })
      } else if (kind !== 'clone') {
        shadow = new Mesh(alienShadowGeometry, droneShadowMaterial)
        shadow.name = 'DroneShadow'
        shadow.rotation.x = -Math.PI / 2
        shadow.position.y = 0.012
        shadow.scale.set(1.2, 0.9, 1)
        group.add(shadow)
        const asset = droneAssets.get(kind)!
        const model = asset.model.clone(true)
        model.scale.setScalar(0.55)
        model.position.y = 0.65
        if (kind === 'gunDrone') model.rotation.y = Math.PI
        group.add(model)
        agentMixer = new AnimationMixer(model)
        const hover = asset.clips.find((clip) => clip.name.endsWith('_Hover'))
        if (hover) agentMixer.clipAction(hover).play()
        const attackName = kind === 'meleeDrone' ? 'Melee_Attack' : kind === 'gunDrone' ? 'Gunner_Fire' : 'Bomber_Explode'
        const attack = asset.clips.find((clip) => clip.name === attackName)
        if (attack) action = agentMixer.clipAction(attack).setLoop(LoopOnce, 1)
        const launchClip = asset.clips.find((clip) => clip.name === 'Bomber_Launch')
        if (launchClip) {
          launch = agentMixer.clipAction(launchClip).setLoop(LoopOnce, 1)
          if (!reducedMotion.matches) launch.play()
        }
      }
      group.position.copy(kind === 'suicideDrone' && shipGroup ? shipGroup.position : player.position)
      if (kind !== 'suicideDrone') {
        const angle = index * Math.PI * 2 / 5
        group.position.x = Math.max(nativeWorldBounds.minX, Math.min(nativeWorldBounds.maxX, group.position.x + Math.cos(angle) * CELL))
        group.position.z = Math.max(nativeWorldBounds.minZ, Math.min(nativeWorldBounds.maxZ, group.position.z + Math.sin(angle) * CELL))
      }
      scene.add(group)
      return { object: group, cooldown: 0, mixer: agentMixer, action, launch, respawn: 0, clone, shadow }
    }

    function disposeAgent(agent: Agent) {
      scene.remove(agent.object)
      agent.mixer?.stopAllAction()
      agent.mixer?.uncacheRoot(agent.mixer.getRoot())
      agent.clone?.rifleMixer.stopAllAction()
      if (agent.clone) agent.clone.rifleMixer.uncacheRoot(agent.clone.rifleMixer.getRoot())
      agent.clone?.materials.forEach((material) => material.dispose())
    }

    function updateCloneAnimation(agent: Agent, moving: boolean, dt: number) {
      const animation = agent.clone
      if (!animation || !agent.mixer) return
      if (reducedMotion.matches) {
        animation.attacking = false
        animation.blink.stop()
        animation.rifleFire.stop()
        if (animation.current !== animation.idle) {
          animation.current.stop()
          animation.current = animation.idle.reset().play()
        }
        agent.mixer.setTime(0)
        animation.rifleMixer.setTime(0)
      } else {
        if (!animation.blink.isRunning()) animation.blink.reset().play()
        if (!animation.attacking) {
          const next = moving ? animation.walk : animation.idle
          if (animation.current !== next) {
            animation.current.fadeOut(0.12)
            animation.current = next.reset().fadeIn(0.12).play()
          }
        }
        agent.mixer.update(dt)
        animation.rifleMixer.update(dt)
      }
    }

    function updateCombat(dt: number) {
      const state = latestRef.current.state
      const upgrades = state.upgrades
      for (const kind of ['clone', 'meleeDrone', 'gunDrone', 'suicideDrone'] as const) {
        const count = agentCount(getUpgradeLevel(state, kind))
        const group = agents.get(kind) ?? []
        const ready = kind === 'clone' ? !!alien && !!knife && !!rifle?.parent && !!rifleFire : droneAssets.has(kind)
        while (ready && group.length < count) group.push(createAgent(kind, group.length))
        while (group.length > count) disposeAgent(group.pop()!)
        if (group.length) agents.set(kind, group)
        else agents.delete(kind)
      }
      const activePositions = [...agents.values()].flatMap((group) => group.filter((agent) => agent.respawn <= 0).map((agent) => agent.object.position))
      const separated = separateAgents(activePositions, dt, nativeWorldBounds)
      if ((!upgrades.autoAttack || !state.autoAttackEnabled) && pursuitIsAutomatic) {
        cancelPursuit()
        const cell = nearestFreeCell(player.position)
        if (cell) {
          heldCell = cell
          target.copy(player.position)
          latestRef.current.onMove(cell.x - state.world.player.x, cell.z - state.world.player.z)
        }
      }
      if (upgrades.autoAttack && state.autoAttackEnabled && !pursued) {
        const next = nearestNative(player.position)
        if (next) pursue(next, true)
      }
      for (const [kind, group] of agents) for (const agent of group) {
        agent.cooldown -= dt
        if (reducedMotion.matches) {
          agent.action?.stop()
          agent.launch?.stop()
        } else if (kind !== 'clone') {
          agent.mixer?.update(dt)
        }
        if (agent.respawn > 0) {
          agent.respawn -= dt
          if (agent.respawn <= 0) {
            agent.action?.stop()
            if (shipGroup) agent.object.position.copy(shipGroup.position)
            if (agent.shadow) agent.shadow.visible = true
            if (!reducedMotion.matches) agent.launch?.reset().play()
          }
          continue
        }
        const next = nearestNative(agent.object.position)
        if (!next) {
          updateCloneAnimation(agent, separated.has(agent.object.position) && !reducedMotion.matches, dt)
          continue
        }
        const delta = next.position.clone().sub(agent.object.position)
        delta.y = 0
        const distance = delta.length()
        const targetData = nativeData.get(next)!
        const range = kind === 'clone' ? 12 : kind === 'gunDrone' ? 7 : 0.9 * (NATIVE_KINDS[targetData.kind].size === 1 ? 1 : targetData.size)
        const moving = distance > range && distance > 0
        if ((kind === 'clone' || kind === 'gunDrone') && distance > 0) agent.object.rotation.y = Math.atan2(delta.x, delta.z)
        if (moving) {
          const step = reducedMotion.matches ? distance - range : Math.min(distance - range, dt * (kind === 'suicideDrone' ? 5 : 3))
          agent.object.position.addScaledVector(delta, step / distance)
          agent.object.rotation.y = Math.atan2(delta.x, delta.z)
        } else if (agent.cooldown <= 0) {
          if (kind === 'suicideDrone') {
            const center = next.position.clone()
            bloodstains.addScorch(center, 2.2)
            showDroneExplosion(center)
            for (const native of [...nativeData.keys()]) if (native.position.distanceTo(center) <= 4) hitNative(native, 3, kind)
            if (!reducedMotion.matches) agent.action?.reset().play()
            agent.respawn = reducedMotion.matches ? 0.01 : 1
            if (agent.shadow) agent.shadow.visible = false
            agent.cooldown = 6
          } else {
            if (kind === 'gunDrone') showBeam(droneMuzzlePosition(agent.object), next.position.clone().add(new Vector3(0, 0.8, 0)), 0xffdf78)
            if (kind === 'clone' && agent.clone) showBeam(rifleMuzzlePosition(agent.clone.rifle), next.position.clone().add(new Vector3(0, 0.8, 0)), 0xffdf78)
            hitNative(next, 3, kind)
            if (!reducedMotion.matches) {
              agent.action?.reset().play()
              if (agent.clone) {
                agent.clone.current.stop()
                agent.clone.current = agent.clone.attack.reset().play()
                agent.clone.attacking = true
                agent.clone.rifleFire.reset().play()
              }
            }
            agent.cooldown = kind === 'clone' ? 0.6 : kind === 'gunDrone' ? 1 : 1.2
          }
        }
        updateCloneAnimation(agent, (moving || separated.has(agent.object.position)) && !reducedMotion.matches, dt)
      }
      satelliteCooldown -= dt
      if (upgrades.satellite && satelliteCooldown <= 0) {
        const next = nearestNative(player.position)
        if (next) {
          const { radius, interval } = satelliteStats(getUpgradeLevel(state, 'satellite'))
          const center = next.position.clone()
          bloodstains.addScorch(center, radius / 2)
          showSatelliteStrike(center, radius)
          for (const native of [...nativeData.keys()]) if (native.position.distanceTo(center) <= radius) hitNative(native, 10, 'satellite')
          satelliteCooldown = interval
        }
      }
      for (let i = effects.length - 1; i >= 0; i--) {
        const effect = effects[i]
        effect.remaining -= dt
        if (reducedMotion.matches && effect.update) effect.remaining = 0
        if (effect.remaining <= 0) {
          scene.remove(effect.object)
          disposeObject(effect.object)
          effects.splice(i, 1)
        } else if (effect.update && effect.duration !== undefined) {
          effect.update(effect.duration - effect.remaining)
        }
      }
    }

    function updateRifle(dt: number) {
      gunCooldown -= dt
      if (latestRef.current.state.upgrades.ak5 && gunCooldown <= 0) {
        const next = nearestNative(player.position, 12, (native) =>
          pointInSector(player.position, native.position, player.rotation.y, 12, Math.PI / 4),
        )
        if (next) {
          const muzzle = rifle?.parent ? rifleMuzzlePosition(rifle) : player.position.clone().add(new Vector3(0, 1, 0))
          showBeam(muzzle, next.position.clone().add(new Vector3(0, 0.8, 0)), 0xffdf78)
          hitNative(next, 3, 'ak5')
          if (!reducedMotion.matches) rifleFire?.reset().play()
          attackRequested = true
          gunCooldown = 0.6
        }
      }
    }

    function reconcileNatives(population: number, bananas: number, dt: number) {
      if (!nativeModel) return
      const count = Math.min(nativeSpawnLimit(bananas), Math.ceil(Math.max(0, population)))
      while (natives.children.length > count) {
        const native = natives.children[natives.children.length - 1] as Group
        if (native === pursued) cancelPursuit()
        const data = nativeData.get(native)
        if (data) removeNativeDetail(native, data)
        nativeData.delete(native)
        natives.remove(native)
      }
      const spawn = advanceNativeSpawns(nativeSpawnElapsed, dt, natives.children.length, count, bananas)
      nativeSpawnElapsed = spawn.elapsed
      const nearLimit = Math.min(8, Math.ceil(nativeSpawnLimit(bananas) / 2))
      let nearCount = 0
      if (spawn.count > 0) {
        for (const native of nativeData.keys()) {
          if (native.position.distanceToSquared(player.position) <= 12 ** 2 && ++nearCount >= nearLimit) break
        }
      }
      for (let i = 0; i < spawn.count; i++) {
        const selectedKind = chooseNativeKind(bananas, population, Math.random())
        const kind = selectedKind === 'normal' || specialAssets.has(selectedKind) ? selectedKind : 'normal'
        const size = (0.9 + Math.random() * 0.2) * NATIVE_KINDS[kind].size
        const position = findNativePosition(player.position, nearCount < nearLimit, NATIVE_KINDS[kind].size === 1 ? 0 : size * 0.4)
        if (!position) {
          if (!warnedNoSpace) console.warn('現地生物が出現できる場所がありません')
          warnedNoSpace = true
          nativeSpawnElapsed = 0
          break
        }
        warnedNoSpace = false
        if (position.distanceToSquared(player.position) <= 12 ** 2) nearCount++
        const native = new Group()
        native.position.copy(position)
        native.rotation.y = Math.random() * Math.PI * 2
        native.scale.setScalar(size)
        const data: NativeData = {
          kind,
          destination: position.clone(),
          wait: Math.random() * 2,
          pathRevision: obstacleRevision,
          spawnElapsed: 0,
          spawnedAt: performance.now(),
          movementElapsed: Math.random() * nativeMovementInterval,
          size,
          health: NATIVE_KINDS[kind].health,
          walkPhase: Math.random() * Math.PI * 2,
          moving: false,
        }
        updateNativeAppearance(data, 0)
        nativeData.set(native, data)
        natives.add(native)
      }
    }

    function nearestFreeCell(position: Vector3) {
      return nearestOpenCell(position, WORLD_GRID, CELL, () => true)
    }

    function updateSceneryVisibility() {
      const obstacles = decorations.flatMap((decoration) =>
        decoration.group.visible && decoration.obstacle ? [decoration.obstacle] : [],
      )
      if (obstacles.length === nativeObstacles.length && obstacles.every((obstacle, index) => obstacle === nativeObstacles[index])) return
      nativeObstacles = obstacles
      obstacleRevision++
      obstacleCells.clear()
      for (const obstacle of nativeObstacles) {
        for (let x = Math.floor(obstacle.minX / obstacleCellSize); x <= Math.floor(obstacle.maxX / obstacleCellSize); x++) {
          for (let z = Math.floor(obstacle.minZ / obstacleCellSize); z <= Math.floor(obstacle.maxZ / obstacleCellSize); z++) {
            const key = `${x},${z}`
            const cell = obstacleCells.get(key)
            if (cell) cell.push(obstacle)
            else obstacleCells.set(key, [obstacle])
          }
        }
      }
    }

    function updateDynamic() {
      const current = latestRef.current.state
      if (heldCell && heldCell.x === current.world.player.x && heldCell.z === current.world.player.z) {
        target.copy(player.position)
      } else {
        heldCell = undefined
        target.set(worldX(current.world.player.x), 0.1, worldZ(current.world.player.z))
      }
      updateSceneryVisibility()
      if (renderCamera() === camera) renderer.render(scene, camera)
    }
    updateRef.current = updateDynamic
    updateDynamic()

    function adjustCamera() {
      cameraOffset.subVectors(camera.position, controls.target)
      const distance = cameraOffset.length()
      const elevation = Math.max(0.01, cameraOffset.y / distance)
      const halfHeight = (camera.top - camera.bottom) / (2 * camera.zoom)
      const requiredDistance = (halfHeight * Math.sqrt(1 - elevation * elevation) + 1) / elevation
      camera.position.copy(controls.target).add(cameraOffset.multiplyScalar(Math.max(cameraDistance, requiredDistance) / distance))
      backdrop.position.x = controls.target.x
      backdrop.position.z = controls.target.z
    }

    centerCameraRef.current = () => {
      if (activeMode === 'fps' && !showingHologram && !transition) {
        fpsYaw = player.rotation.y
        fpsPitch = 0
        updateFpsCamera()
        return
      }
      controls.enableDamping = false
      controls.update()
      controls.enableDamping = true
      const view = previousView ?? currentView()
      const offset = view.position.clone().sub(view.target)
      controls.target.copy(player.position)
      camera.position.copy(controls.target).add(offset)
      followedPosition.copy(player.position)
      camera.zoom = view.zoom
      camera.updateProjectionMatrix()
      previousView = undefined
      transition = undefined
      controls.enabled = true
      controls.update()
      adjustCamera()
    }

    function resize() {
      if (element.clientWidth === 0 || element.clientHeight === 0) return
      const width = element.clientWidth
      const height = element.clientHeight
      const aspect = width / height
      fpsCamera.aspect = aspect
      fpsCamera.updateProjectionMatrix()
      const viewHeight = 25 / aspect
      camera.left = -viewHeight * aspect / 2
      camera.right = viewHeight * aspect / 2
      camera.top = viewHeight / 2
      camera.bottom = -viewHeight / 2
      camera.near = 0.1
      camera.far = 20000
      camera.updateProjectionMatrix()
      adjustCamera()
      renderer.setSize(width, height)
      cssRenderer.setSize(width, height)
      if (showingHologram) {
        const oldTarget = focusTarget.clone()
        layoutHologram()
        if (transition?.opening) {
          transition.to.position.add(focusTarget.clone().sub(oldTarget))
          transition.to.target.copy(focusTarget)
        } else {
          camera.position.add(focusTarget.clone().sub(oldTarget))
          controls.target.copy(focusTarget)
        }
      }
      if (renderCamera() === camera) renderer.render(scene, camera)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(container)
    resize()

    const raycaster = new Raycaster()
    const pointer = new Vector3()
    function cellAt(event: Pick<PointerEvent, 'clientX' | 'clientY'>) {
      const rect = renderer.domElement.getBoundingClientRect()
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1, 0)
      raycaster.setFromCamera(new Vector2(pointer.x, pointer.y), renderCamera())
      const hit = raycaster.intersectObject(base, false)[0]
      if (!hit) return null
      const x = Math.max(WORLD_GRID.minX, Math.min(WORLD_GRID.maxX, Math.round(hit.point.x / CELL)))
      const z = Math.max(WORLD_GRID.minZ, Math.min(WORLD_GRID.maxZ, Math.round(hit.point.z / CELL)))
      return { x, z, hit: hit.point }
    }

    function interactionAt(event: Pick<PointerEvent, 'clientX' | 'clientY'>) {
      const cell = cellAt(event)
      const shipTargets = shipGroup?.visible && shipModel ? [shipModel] : []
      const picks = [nativePick, ...Array.from(specialAssets.values(), (asset) => asset.pick)]
      const hits = raycaster.intersectObjects([base, ...(renderCamera() === fpsCamera ? [] : [player]), ...natives.children, ...picks, ...shipTargets], true)
      let shipHit: Object3D | null = hits[0]?.object ?? null
      while (shipHit && shipHit !== shipModel) shipHit = shipHit.parent
      if (shipHit === shipModel && shipModel) return { type: 'ship' } as const
      if (hits[0]?.object instanceof InstancedMesh && picks.includes(hits[0].object) && hits[0].instanceId !== undefined) {
        const farNatives = hits[0].object === nativePick
          ? visibleFarNatives
          : Array.from(specialAssets.values()).find((asset) => asset.pick === hits[0].object)!.visible
        const native = farNatives[hits[0].instanceId]
        if (native && nativeData.has(native)) return { type: 'native', native } as const
      }
      let hit: Object3D | null = hits[0]?.object ?? null
      while (hit && hit.parent !== natives) hit = hit.parent
      if (hit instanceof Group && nativeData.has(hit)) return { type: 'native', native: hit } as const
      return cell ? { type: 'ground', cell } as const : null
    }

    const pointerStart = { x: 0, y: 0, lastX: 0, lastY: 0, moved: false, active: false }
    let hoverPointer: { clientX: number; clientY: number } | undefined
    let hoverTimer: number | undefined
    let nextHoverUpdate = 0
    const hoverCameraWorld = new Matrix4()
    const hoverCameraProjection = new Matrix4()
    function clearHover() {
      hoverIndicator.visible = false
      if (hoverTimer !== undefined) window.clearTimeout(hoverTimer)
      hoverTimer = undefined
    }
    function scheduleHover() {
      if (hoverTimer !== undefined || !hoverPointer) return
      hoverTimer = window.setTimeout(() => {
        hoverTimer = undefined
        if (!hoverPointer || pointerStart.active || latestRef.current.hologramOpen || transition) {
          hoverIndicator.visible = false
          return
        }
        const rect = renderer.domElement.getBoundingClientRect()
        if (hoverPointer.clientX < rect.left || hoverPointer.clientX >= rect.right || hoverPointer.clientY < rect.top || hoverPointer.clientY >= rect.bottom) {
          hoverIndicator.visible = false
          return
        }
        const interaction = interactionAt(hoverPointer)
        hoverIndicator.visible = interaction?.type === 'ground'
        if (interaction?.type === 'ground') hoverIndicator.position.set(worldX(interaction.cell.x), 0.11, worldZ(interaction.cell.z))
      }, 100)
    }
    function onPointerDown(event: PointerEvent) {
      if (event.button !== 0) return
      clearHover()
      if (event.pointerType === 'touch') hoverPointer = undefined
      pointerStart.x = event.clientX
      pointerStart.y = event.clientY
      pointerStart.lastX = event.clientX
      pointerStart.lastY = event.clientY
      pointerStart.moved = false
      pointerStart.active = true
      if (renderCamera() === fpsCamera) renderer.domElement.setPointerCapture(event.pointerId)
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== 'touch') hoverPointer = { clientX: event.clientX, clientY: event.clientY }
      if (!pointerStart.active) {
        scheduleHover()
        return
      }
      if (Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) {
        pointerStart.moved = true
      }
      if (pointerStart.moved && renderCamera() === fpsCamera) {
        fpsYaw += (event.clientX - pointerStart.lastX) * 0.005
        fpsPitch = Math.max(-1.35, Math.min(1.35, fpsPitch - (event.clientY - pointerStart.lastY) * 0.005))
        updateFpsCamera()
      }
      pointerStart.lastX = event.clientX
      pointerStart.lastY = event.clientY
    }

    function onPointerCancel() {
      pointerStart.active = false
      hoverPointer = undefined
      clearHover()
    }

    function onPointerLeave() {
      hoverPointer = undefined
      clearHover()
    }

    function onPointerUp(event: PointerEvent) {
      if (!pointerStart.active || pointerStart.moved || event.button !== 0) {
        pointerStart.active = false
        scheduleHover()
        return
      }
      pointerStart.active = false
      const active = latestRef.current
      if (active.hologramOpen || transition) return
      const interaction = interactionAt(event)
      if (interaction?.type === 'ship') {
        active.onOpenHologram()
        return
      }
      if (interaction?.type === 'native') {
        pursue(interaction.native)
        return
      }
      if (interaction?.type !== 'ground') return
      cancelPursuit()
      active.onMove(interaction.cell.x - active.state.world.player.x, interaction.cell.z - active.state.world.player.z)
      scheduleHover()
    }

    function onKey(event: KeyboardEvent) {
      if (latestRef.current.hologramOpen) {
        if (event.key === 'Escape') latestRef.current.onCloseHologram()
        return
      }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement || (event.target instanceof HTMLElement && event.target.isContentEditable)) return
      if (event.key.toLowerCase() === 'u' && !event.ctrlKey && !event.altKey && !event.metaKey && shipGroup) {
        event.preventDefault()
        latestRef.current.onOpenHologram()
        return
      }
      if (event.key.toLowerCase() === 'h' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        let nearest: Group | undefined
        let distance = Infinity
        for (const native of nativeData.keys()) {
          if (!native.visible) continue
          const next = native.position.distanceToSquared(player.position)
          if (next < distance) {
            distance = next
            nearest = native
          }
        }
        if (nearest) {
          event.preventDefault()
          pursue(nearest)
        }
        return
      }
    }
    let lastFrame = 0
    let elapsed = 0
    function animate(now = 0) {
      if (disposed) return
      const frameTime = lastFrame ? Math.max(0, (now - lastFrame) / 1000) : 0
      const dt = Math.min(frameTime, 0.05)
      lastFrame = now
      elapsed += dt
      bloodstains.update()
      const ambientTime = reducedMotion.matches ? 0 : elapsed
      for (const decoration of decorations) {
        if (decoration.sway) {
          decoration.sway.rotation.z = Math.sin(ambientTime * 1.2 + decoration.phase) * decoration.strength
          decoration.sway.rotation.x = Math.sin(ambientTime * 0.8 + decoration.phase) * decoration.strength * 0.4
        }
      }
      for (const { puff, material, phase } of smoke) {
        const progress = (ambientTime * 0.16 + phase) % 1
        puff.position.set(1.0 + progress * 0.45 + Math.sin(progress * 5 + phase * 6) * 0.12, 1.0 + progress * 2.4, 0.25 + Math.sin(progress * 4 + phase * 5) * 0.15)
        puff.scale.setScalar(0.35 + progress * 0.85)
        material.opacity = 0.42 * Math.min(1, progress * 5) * (1 - progress)
      }
      const currentState = latestRef.current.state
      if (currentState.debugMode !== damageMeterActive) {
        damageMeterActive = currentState.debugMode
        damageMeter.clear()
        nextDpsUpdate = 0
      }
      if (damageMeterActive && now >= nextDpsUpdate) {
        latestRef.current.onDpsChange(damageMeter.dps(now))
        nextDpsUpdate = now + 250
      }
      if (currentState.population <= 0) cancelPursuit()
      reconcileNatives(currentState.population, currentState.bananas, Math.min(frameTime, 1))
      const focus = viewFocus()
      for (const [native, data] of nativeData) {
        data.movementElapsed += dt
        const nearCamera = native.position.distanceToSquared(focus) < 24 ** 2
        const nearPlayer = native.position.distanceToSquared(player.position) < 12 ** 2
        if (!data.detail && !nearCamera && !nearPlayer && native !== pursued && data.movementElapsed < nativeMovementInterval) continue
        const movementDt = data.movementElapsed
        data.movementElapsed = 0
        data.moving = false
        const clearance = NATIVE_KINDS[data.kind].size === 1 ? 0 : data.size * 0.4
        if (!nativePointIsClear(native.position, clearance)) {
          const cell = nearestOpenCell(native.position, WORLD_GRID, CELL, (x, z) => nativePointIsClear({ x: worldX(x), z: worldZ(z) }, clearance))
          if (!cell) {
            if (!warnedNoSpace) console.warn('現地生物が移動できる場所がありません')
            warnedNoSpace = true
            native.visible = false
            if (native === pursued) cancelPursuit()
            continue
          }
          warnedNoSpace = false
          native.position.set(worldX(cell.x), 0.1, worldZ(cell.z))
          data.destination.copy(native.position)
          data.pathRevision = obstacleRevision
          data.wait = 0
        }
        native.visible = true
        if (reducedMotion.matches) continue
        if (data.wait > 0) {
          data.wait -= movementDt
          continue
        }
        if (data.pathRevision !== obstacleRevision) {
          if (!nativeSegmentIsClear(native.position, data.destination, clearance)) data.destination.copy(native.position)
          data.pathRevision = obstacleRevision
        }
        const dx = data.destination.x - native.position.x
        const dz = data.destination.z - native.position.z
        const distance = Math.hypot(dx, dz)
        if (distance < 0.05) {
          const next = chooseNativeDestination(native, clearance)
          if (next) data.destination.copy(next)
          data.wait = 0.5 + Math.random() * 2
        } else {
          const step = Math.min(distance, 0.7 * movementDt)
          native.position.x += dx / distance * step
          native.position.z += dz / distance * step
          native.rotation.y = Math.atan2(dx, dz)
          data.moving = true
        }
      }
      for (const data of nativeData.values()) {
        if (data.spawnElapsed < nativeAppearanceDuration) updateNativeAppearance(data, dt, false)
      }
      for (const [death, data] of deaths) {
        data.elapsed += dt
        if (data.elapsed >= NATIVE_DEATH_DURATION) {
          nativeDeaths.remove(death)
          deaths.delete(death)
        }
      }
      rebuildNativeBuckets()
      attackCooldown -= dt
      updateCombat(dt)
      updateZombies(Math.min(frameTime, 1))
      const destination = pursued ? pursued.position : target
      const dx = destination.x - player.position.x
      const dz = destination.z - player.position.z
      const distance = Math.hypot(dx, dz)
      const pursuedData = pursued ? nativeData.get(pursued) : undefined
      const stopDistance = pursued ? 0.85 * (pursuedData && NATIVE_KINDS[pursuedData.kind].size !== 1 ? pursuedData.size : 1) : 0
      const progress = advanceTowards(distance, stopDistance, 12 * dt)
      const moving = distance > stopDistance + 0.001 && !reducedMotion.matches
      if (moving) {
        player.position.x += dx / distance * progress.step
        player.position.z += dz / distance * progress.step
        player.rotation.y = Math.atan2(dx, dz)
      } else if (!pursued) {
        player.position.x = target.x
        player.position.z = target.z
      }
      player.position.y = 0.1

      if (pursued && attackCooldown <= 0 && (progress.arrived || reducedMotion.matches) && distance > 0) player.rotation.y = Math.atan2(dx, dz)
      updateRifle(dt)
      if (pursued && attackCooldown <= 0 && (progress.arrived || reducedMotion.matches)) {
        if (reducedMotion.matches) {
          player.position.x = pursued.position.x
          player.position.z = pursued.position.z
        }
        const cell = nearestFreeCell(player.position)
        if (cell) {
          const active = latestRef.current
          heldCell = cell
          target.copy(player.position)
          active.onMove(cell.x - active.state.world.player.x, cell.z - active.state.world.player.z)
          hitNative(pursued, currentWeapon(active.state.upgrades) === 'hand' ? 1 : 3, 'player')
          attackRequested = true
          attackCooldown = 0.75
        }
      }

      if (mixer) {
        const current = latestRef.current
        if (knife) knife.visible = currentWeapon(current.state.upgrades) === 'knife'
        if (rifle) rifle.visible = currentWeapon(current.state.upgrades) === 'ak5'
        if (reducedMotion.matches) {
          attacking = false
          blinkAction?.stop()
          attackRequested = false
          const idle = actions.get(currentWeapon(current.state.upgrades) === 'ak5' ? 'Alien_Rifle_Idle' : 'Alien_Idle')
          if (currentAction !== idle && idle) {
            currentAction?.stop()
            currentAction = idle.reset().play()
          }
          mixer.setTime(0)
        } else {
          if (blinkAction && !blinkAction.isRunning()) blinkAction.reset().play()
          if (attackRequested) {
            attackRequested = false
            const weapon = currentWeapon(current.state.upgrades)
            const name = weapon === 'knife' ? 'Alien_Attack_Knife' : weapon === 'ak5' ? 'Alien_Rifle_Fire' : 'Alien_Attack_Fist'
            const attack = actions.get(name)
            if (attack) {
              currentAction?.stop()
              attack.reset().setLoop(LoopOnce, 1).play()
              currentAction = attack
              attacking = true
            }
          }
          if (!attacking) {
            const armed = currentWeapon(current.state.upgrades) === 'ak5'
            const next = actions.get(armed ? (moving ? 'Alien_Rifle_Walk' : 'Alien_Rifle_Idle') : (moving ? 'Alien_Walk' : 'Alien_Idle'))
            if (next && currentAction !== next) {
              currentAction?.fadeOut(0.12)
              next.reset().fadeIn(0.12).play()
              currentAction = next
            }
          }
          mixer.update(dt)
        }
      }
      if (reducedMotion.matches) rifleFire?.stop()
      else rifleMixer?.update(dt)

      changeCameraMode(latestRef.current.cameraMode)
      const shouldShow = latestRef.current.hologramOpen && !!shipGroup
      if (shouldShow !== showingHologram) {
        showingHologram = shouldShow
        if (shouldShow) {
          previousView ??= currentView()
          hologramPlayerPosition.copy(player.position)
          hologram.quaternion.copy(camera.quaternion)
          layoutHologram()
          const offset = camera.position.clone().sub(controls.target)
          transition = {
            from: currentView(),
            to: { position: focusTarget.clone().add(offset), target: focusTarget.clone(), zoom: focusZoom },
            elapsed: 0,
            opening: true,
          }
          controls.enabled = false
        } else if (previousView) {
          if (activeMode === 'follow') {
            followDelta.subVectors(player.position, hologramPlayerPosition)
            previousView.position.add(followDelta)
            previousView.target.add(followDelta)
            followedPosition.add(followDelta)
          }
          transition = { from: currentView(), to: previousView, elapsed: 0, opening: false }
        }
      }
      hologram.visible = showingHologram
      shipUpgradeMarker.visible = !!shipGroup?.visible && latestRef.current.upgradeAvailable && !showingHologram
      if (transition) {
        transition.elapsed += frameTime
        const progress = reducedMotion.matches ? 1 : Math.min(transition.elapsed / 0.8, 1)
        const eased = progress * progress * (3 - 2 * progress)
        camera.position.lerpVectors(transition.from.position, transition.to.position, eased)
        controls.target.lerpVectors(transition.from.target, transition.to.target, eased)
        camera.zoom = transition.from.zoom + (transition.to.zoom - transition.from.zoom) * eased
        camera.updateProjectionMatrix()
        if (progress === 1) {
          if (!transition.opening) {
            previousView = undefined
            controls.enabled = activeMode !== 'fps'
          }
          transition = undefined
        }
      }
      if (activeMode === 'follow' && !showingHologram && !transition) {
        updateCameraFollow(camera.position, controls.target, followedPosition, player.position, followDelta, frameTime, reducedMotion.matches)
      }
      controls.update()
      adjustCamera()
      updateFpsCamera()
      const hoverCamera = renderCamera()
      hoverCamera.updateMatrixWorld()
      if (latestRef.current.hologramOpen || transition || pointerStart.active) {
        clearHover()
      } else if (hoverPointer && (now >= nextHoverUpdate || !hoverCameraWorld.equals(hoverCamera.matrixWorld) || !hoverCameraProjection.equals(hoverCamera.projectionMatrix))) {
        hoverCameraWorld.copy(hoverCamera.matrixWorld)
        hoverCameraProjection.copy(hoverCamera.projectionMatrix)
        nextHoverUpdate = now + 250
        scheduleHover()
      }
      if (projection) {
        projection.visible = latestRef.current.hologramOpen
        projection.rotation.y = reducedMotion.matches ? 0 : elapsed * 0.18
      }
      updateNativeInstances(dt)
      updateZombieInstances(dt)
      for (const [death, data] of deaths) {
        nativeSphere.center.copy(death.position).y += 0.5 * death.scale.x
        nativeSphere.radius = 3 * death.scale.x
        if (!nativeFrustum.intersectsSphere(nativeSphere)) continue
        const pose = nativeDeathPose(data.elapsed)
        data.body.rotation.x = pose.angle
        data.body.scale.setScalar(Math.max(0.001, pose.bodyScale))
        data.skulls.forEach(({ object: skull, offset, pattern }) => {
          const roll = nativeSkullRoll(data.elapsed, pattern)
          skull.visible = pose.skullVisible
          skull.position.set(offset + roll.directionX * roll.distance, roll.groundHeight * skull.scale.x + roll.height, 1 + roll.directionZ * roll.distance)
          updateNativeSkullRotation(skull.quaternion, roll, pattern, 0.34 * skull.scale.x)
        })
      }
      const shake = cameraShake.update(dt, reducedMotion.matches)
      const viewCamera = renderCamera()
      const viewHeight = viewCamera === fpsCamera ? 2 * Math.tan(fpsCamera.fov * Math.PI / 360) : (camera.top - camera.bottom) / camera.zoom
      unshakenCameraPosition.copy(viewCamera.position)
      viewCamera.translateX(shake.x * viewHeight)
      viewCamera.translateY(shake.y * viewHeight)
      const alienWasVisible = alien?.visible
      if (alien && viewCamera === fpsCamera) alien.visible = false
      renderer.render(scene, viewCamera)
      cssRenderer.render(scene, viewCamera)
      if (alien && alienWasVisible !== undefined) alien.visible = alienWasVisible
      viewCamera.position.copy(unshakenCameraPosition)
      viewCamera.updateMatrixWorld()
      animationFrame = window.requestAnimationFrame(animate)
    }
    animate()

    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerup', onPointerUp)
    renderer.domElement.addEventListener('pointercancel', onPointerCancel)
    renderer.domElement.addEventListener('pointerleave', onPointerLeave)
    window.addEventListener('keydown', onKey)

    for (const [kind, file, required] of [
      ['meleeDrone', 'drone-melee.glb', ['Melee_Hover', 'Melee_Attack']],
      ['gunDrone', 'drone-gunner.glb', ['Gunner_Hover', 'Gunner_Fire']],
      ['suicideDrone', 'drone-bomber.glb', ['Bomber_Hover', 'Bomber_Launch', 'Bomber_Explode']],
    ] as const) {
      new GLTFLoader().load(
        `${import.meta.env.BASE_URL}models/${file}`,
        (gltf) => {
          if (disposed) {
            disposeObject(gltf.scene)
            return
          }
          const missing = required.filter((name) => !gltf.animations.some((clip) => clip.name === name))
          if (missing.length || (kind === 'gunDrone' && !gltf.scene.getObjectByName('Gunner_barrel_tip'))) {
            console.error(`${file}に必要なアニメーションまたは銃口がありません`, missing)
            disposeObject(gltf.scene)
            setError(`${file}のモデルが不完全です。`)
            return
          }
          setMaterialToon(gltf.scene, gradient)
          droneAssets.set(kind, { model: gltf.scene, clips: gltf.animations })
        },
        undefined,
        (reason) => {
          if (disposed) return
          console.error(`${file}を読み込めませんでした`, reason)
          setError(`${file}を読み込めませんでした。`)
        },
      )
    }

    function mountRifle() {
      if (!alien || !rifle) return
      const arm = alien.getObjectByName('ArmR')
      if (!arm) {
        console.error('エイリアンモデルに右腕のボーンがありません')
        setError('AK5を装備できませんでした。')
        return
      }
      mountAlienRifle(arm, rifle)
    }

    new GLTFLoader().load(
      `${import.meta.env.BASE_URL}models/ak5.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene)
          return
        }
        const fire = gltf.animations.find((clip) => clip.name === 'AK5_Fire')
        if (!fire || !gltf.scene.getObjectByName('Rifle_muzzle_flash')) {
          console.error('AK5の発砲アニメーションまたは銃口がありません')
          disposeObject(gltf.scene)
          setError('AK5のモデルが不完全です。')
          return
        }
        setMaterialToon(gltf.scene, gradient)
        rifle = gltf.scene
        rifle.visible = false
        rifleMixer = new AnimationMixer(rifle)
        rifleFire = rifleMixer.clipAction(fire).setLoop(LoopOnce, 1)
        mountRifle()
      },
      undefined,
      (reason) => {
        if (disposed) return
        console.error('AK5モデルを読み込めませんでした', reason)
        setError('AK5モデルを読み込めませんでした。')
      },
    )

    new GLTFLoader().load(
      `${import.meta.env.BASE_URL}models/environment.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene)
          return
        }
        const ship = gltf.scene.getObjectByName('Ship')
        const tree = gltf.scene.getObjectByName('Tree')
        const grass = gltf.scene.getObjectByName('Grass')
        const rock = gltf.scene.getObjectByName('Rock')
        if (!ship || !tree || !grass || !rock) {
          console.error('環境モデルに必要なオブジェクトがありません')
          disposeObject(gltf.scene)
          setError('環境モデルが不完全です。モデルを確認してください。')
          return
        }
        sceneryModel = gltf.scene
        setMaterialToon(sceneryModel, gradient)
        const shadowGeometry = new RingGeometry(0, 0.7, 20)
        const shadowMaterial = createShadowMaterial(0x384d43, 0.22)
        function addDecoration(source: Object3D, x: number, z: number, strength = 0, scale = 1, radiusX = 0, radiusZ = 0) {
          const group = new Group()
          group.position.set(worldX(x), 0.1, worldZ(z))
          const shape = new Group()
          shape.scale.setScalar(scale)
          shape.add(source.clone())
          group.add(shape)
          if (source !== ship) {
            const shadow = new Mesh(shadowGeometry, shadowMaterial)
            shadow.rotation.x = -Math.PI / 2
            shadow.position.y = 0.01
            shadow.scale.setScalar(source === grass ? 0.5 : scale)
            group.add(shadow)
          }
          scenery.add(group)
          let obstacle: Obstacle | undefined
          if (source !== grass) {
            group.updateMatrixWorld(true)
            const bounds = new Box3().setFromObject(shape).expandByScalar(0.35)
            obstacle = { minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z, maxZ: bounds.max.z }
          }
          decorations.push({ group, x, z, radiusX, radiusZ, obstacle, sway: strength ? shape : undefined, phase: x * 1.7 + z * 0.8, strength })
          return group
        }
        shipGroup = addDecoration(ship, -3, -1, 0, 1, 2, 1)
        shipModel = shipGroup.children[0]
        shipGroup.add(hologram)
        shipGroup.add(shipUpgradeMarker)
        projection = new Group()
        projection.visible = false
        const beam = new Mesh(
          new ConeGeometry(1.25, 2.4, 32, 1, true),
          new MeshBasicMaterial({ color: 0x68f9ed, transparent: true, opacity: 0.06, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }),
        )
        beam.rotation.x = Math.PI
        beam.position.y = 2.05
        projection.add(beam)
        const holoRing = new Mesh(
          new RingGeometry(1.05, 1.12, 48),
          new MeshBasicMaterial({ color: 0x8cfff3, transparent: true, opacity: 0.65, depthWrite: false, side: DoubleSide, blending: AdditiveBlending }),
        )
        holoRing.rotation.x = -Math.PI / 2
        holoRing.position.y = 3.25
        projection.add(holoRing)
        shipGroup.add(projection)
        const smokeGeometry = new SphereGeometry(0.42, 8, 6)
        for (let i = 0; i < 6; i++) {
          const material = new MeshBasicMaterial({ color: 0x667772, transparent: true, opacity: 0, depthWrite: false })
          const puff = new Mesh(smokeGeometry, material)
          shipGroup.add(puff)
          smoke.push({ puff, material, phase: (i + 0.5) / 6 })
        }
        for (const [x, z, scale] of [[-7, -5, 1], [-6, 2, 0.9], [0, -3, 0.9], [7, 0, 1.1], [-8, 4, 0.9]]) {
          addDecoration(tree, x, z, 0.045, scale)
        }
        for (const [x, z, scale] of [[-5, 3, 1], [-1, -4, 0.9], [3, 1, 1.1], [6, 4, 0.9], [-8, -2, 1], [4, -5, 1]]) {
          addDecoration(grass, x, z, 0.12, scale)
        }
        for (const [x, z, scale] of [[-4, 5, 1], [2, -3, 0.8], [8, -6, 1.1], [7, 5, 0.9]]) {
          addDecoration(rock, x, z, 0, scale)
        }
        for (const offsetX of [-32, -16, 0, 16, 32]) {
          for (const offsetZ of [-32, -16, 0, 16, 32]) {
            if (offsetX === 0 && offsetZ === 0) continue
            addDecoration(tree, offsetX - 4, offsetZ - 3, 0.045, 0.9)
            addDecoration(grass, offsetX + 2, offsetZ - 2, 0.12, 1)
            addDecoration(rock, offsetX + 4, offsetZ + 3, 0, 0.9)
          }
        }
        updateSceneryVisibility()
        latestRef.current.onShipReady(true)
      },
      undefined,
      (reason) => {
        if (disposed) return
        console.error('環境モデルを読み込めませんでした', reason)
        setError('環境モデルを読み込めませんでした。ページを再読み込みしてください。')
      },
    )

    new GLTFLoader().load(
      `${import.meta.env.BASE_URL}models/native.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene)
          return
        }
        const bounds = new Box3().setFromObject(gltf.scene)
        const size = bounds.getSize(new Vector3())
        const center = bounds.getCenter(new Vector3())
        if (!Number.isFinite(size.y) || size.y <= 0) {
          console.error('現地生物モデルのサイズが不正です', size)
          disposeObject(gltf.scene)
          setError('現地生物モデルのサイズが不正です。')
          return
        }
        setMaterialToon(gltf.scene, gradient)
        const required = ['Native_Idle', 'Native_Walk', 'Native_Blink']
        const missing = required.filter((name) => !gltf.animations.some((clip) => clip.name === name))
        if (missing.length) {
          console.error('現地生物モデルに必要なアニメーションがありません', missing)
          disposeObject(gltf.scene)
          setError('現地生物モデルのアニメーションが不完全です。モデルを確認してください。')
          return
        }
        nativeScale = 1.35 / size.y
        gltf.scene.scale.setScalar(nativeScale)
        gltf.scene.position.set(-center.x * nativeScale, -bounds.min.y * nativeScale, -center.z * nativeScale)
        nativeModel = gltf.scene
        nativeAnimations = gltf.animations
        const walk = gltf.animations.find((clip) => clip.name === 'Native_Walk')!
        nativeWalkDuration = walk.duration
        createNativeInstances(nativeModel, walk, nativeInstances, nativePick, nativeWalkBlendAttribute)
        if (!nativeInstances.length) {
          console.error('現地生物モデルに描画可能なメッシュがありません')
          setError('現地生物モデルを表示できませんでした。')
          return
        }
        const goldModel = createGoldNative(nativeModel)
        const goldInstances: InstancedMesh[] = []
        const goldPick = new InstancedMesh(nativePickGeometry, nativePickMaterial, MAX_NATIVE_INSTANCES)
        goldPick.count = 0
        goldPick.boundingSphere = new Sphere(new Vector3(), 200)
        const goldWalkBlend = new InstancedBufferAttribute(new Float32Array(MAX_NATIVE_INSTANCES), 1)
        createNativeInstances(goldModel, walk, goldInstances, goldPick, goldWalkBlend)
        specialAssets.set('gold', { model: goldModel, animations: nativeAnimations, instances: goldInstances, walkBlend: goldWalkBlend, walkDuration: walk.duration, pick: goldPick, visible: [] })
        reconcileNatives(latestRef.current.state.population, latestRef.current.state.bananas, 0)
      },
      undefined,
      (reason) => {
        if (disposed) return
        console.error('現地生物モデルを読み込めませんでした', reason)
        setError('現地生物モデルを読み込めませんでした。ページを再読み込みしてください。')
      },
    )

    for (const [kind, file] of [['muscle', 'native-muscle.glb'], ['three-head', 'native-three-head.glb']] as const) {
      new GLTFLoader().load(
        `${import.meta.env.BASE_URL}models/${file}`,
        (gltf) => {
          if (disposed) {
            disposeObject(gltf.scene)
            return
          }
          const bounds = new Box3().setFromObject(gltf.scene)
          const size = bounds.getSize(new Vector3())
          const center = bounds.getCenter(new Vector3())
          const missing = ['Native_Idle', 'Native_Walk', 'Native_Blink'].filter((name) => !gltf.animations.some((clip) => clip.name === name))
          if (!Number.isFinite(size.y) || size.y <= 0 || missing.length) {
            console.error(`${file}のモデルまたはアニメーションが不正です`, missing, size)
            disposeObject(gltf.scene)
            setError(`${file}のモデルが不完全です。`)
            return
          }
          setMaterialToon(gltf.scene, gradient)
          const scale = 1.35 / size.y
          gltf.scene.scale.setScalar(scale)
          gltf.scene.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
          const instances: InstancedMesh[] = []
          const pick = new InstancedMesh(specialPickGeometry, nativePickMaterial, MAX_NATIVE_INSTANCES)
          pick.count = 0
          pick.boundingSphere = new Sphere(new Vector3(), 200)
          const walk = gltf.animations.find((clip) => clip.name === 'Native_Walk')!
          const walkBlend = new InstancedBufferAttribute(new Float32Array(MAX_NATIVE_INSTANCES), 1)
          createNativeInstances(gltf.scene, walk, instances, pick, walkBlend)
          if (!instances.length) {
            console.error(`${file}に描画可能なメッシュがありません`)
            disposeObject(gltf.scene)
            setError(`${file}を表示できませんでした。`)
            return
          }
          specialAssets.set(kind, { model: gltf.scene, animations: gltf.animations, instances, walkBlend, walkDuration: walk.duration, pick, visible: [] })
        },
        undefined,
        (reason) => {
          if (disposed) return
          console.error(`${file}を読み込めませんでした`, reason)
          setError(`${file}を読み込めませんでした。`)
        },
      )
    }

    new GLTFLoader().load(
      `${import.meta.env.BASE_URL}models/native-death.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene)
          return
        }
        const skull = gltf.scene.getObjectByName('Native_Skull_Rig')
        if (!skull) {
          console.error('現地生物死亡モデルにドクロがありません')
          disposeObject(gltf.scene)
          setError('現地生物死亡モデルが不完全です。モデルを確認してください。')
          return
        }
        setMaterialToon(gltf.scene, gradient)
        nativeDeathModel = gltf.scene
        skullTemplate = skull
      },
      undefined,
      (reason) => {
        if (disposed) return
        console.error('現地生物死亡モデルを読み込めませんでした', reason)
        setError('現地生物死亡モデルを読み込めませんでした。ページを再読み込みしてください。')
      },
    )

    new GLTFLoader().load(
      `${import.meta.env.BASE_URL}models/alien.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene)
          return
        }
        const required = ['Alien_Idle', 'Alien_Walk', 'Alien_Attack_Fist', 'Alien_Attack_Knife', 'Alien_Blink']
        const missing = required.filter((name) => !gltf.animations.some((clip) => clip.name === name))
        let knifeObject: Object3D | undefined
        gltf.scene.traverse((object) => {
          if (object.name.startsWith('Alien_Knife') || object.name.startsWith('Alien Knife')) knifeObject = object
        })
        if (missing.length || !knifeObject) {
          console.error('エイリアンモデルに必要なアニメーションまたはナイフがありません', missing)
          disposeObject(gltf.scene)
          setError('エイリアンモデルが不完全です。モデルを確認してください。')
          return
        }

        let blink: AnimationClip
        try {
          blink = createAlienBlink(gltf.scene, gltf.animations.find((clip) => clip.name === 'Alien_Blink')!)
        } catch (reason) {
          console.error('エイリアンの瞬きを設定できませんでした', reason)
          disposeObject(gltf.scene)
          setError('エイリアンモデルの目が不正です。')
          return
        }
        alien = gltf.scene
        knife = knifeObject
        setMaterialToon(alien, gradient)
        const bounds = new Box3().setFromObject(alien)
        const size = bounds.getSize(new Vector3())
        const center = bounds.getCenter(new Vector3())
        if (!Number.isFinite(size.y) || size.y <= 0) {
          console.error('エイリアンモデルのサイズが不正です', size)
          disposeObject(alien)
          alien = undefined
          setError('エイリアンモデルのサイズが不正です。')
          return
        }
        let clips: AnimationClip[]
        try {
          clips = prepareAlienKnife(alien, knife, gltf.animations)
        } catch (reason) {
          console.error('ナイフを設定できませんでした', reason)
          disposeObject(alien)
          alien = undefined
          setError('エイリアンモデルのナイフが不正です。')
          return
        }
        const scale = 1.8 / size.y
        alien.scale.setScalar(scale)
        alien.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
        const facing = new Group()
        facing.add(alien)
        player.add(facing)
        mountRifle()

        mixer = new AnimationMixer(alien)
        const rifleClips = createRifleClips(clips.find((clip) => clip.name === 'Alien_Idle')!, clips.find((clip) => clip.name === 'Alien_Walk')!)
        for (const clip of [...clips, ...rifleClips]) actions.set(clip.name, mixer.clipAction(clip.name === 'Alien_Blink' ? blink : clip))
        blinkAction = actions.get('Alien_Blink')?.reset().play()
        mixer.addEventListener('finished', (event) => {
          if (event.action === currentAction) attacking = false
        })
      },
      undefined,
      (reason) => {
        if (disposed) return
        console.error('エイリアンモデルを読み込めませんでした', reason)
        setError('エイリアンモデルを読み込めませんでした。ページを再読み込みしてください。')
      },
    )

    new GLTFLoader().load(
      `${import.meta.env.BASE_URL}models/planet.glb`,
      (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene)
          return
        }
        model = gltf.scene
        model.traverse((object) => {
          if (object instanceof Mesh && !object.name.match(/^(Map Island|Map Path|Grass Patch)/)) object.visible = false
        })
        setMaterialToon(model, gradient)
        const bounds = new Box3().setFromObject(model)
        const size = bounds.getSize(new Vector3())
        const center = bounds.getCenter(new Vector3())
        model.position.x -= center.x
        model.position.z -= center.z
        model.position.y -= bounds.min.y - 0.02
        model.scale.setScalar(Math.min(29 / size.x, 22 / size.z))
        model.renderOrder = -1
        scene.add(model)
        resize()
      },
      undefined,
      (reason) => {
        if (disposed) return
        console.error('地形モデルを読み込めませんでした', reason)
        setError('地形モデルを読み込めませんでした。操作は利用できます。')
      },
    )

    return () => {
      disposed = true
      window.cancelAnimationFrame(animationFrame)
      observer.disconnect()
      controls.dispose()
      window.removeEventListener('keydown', onKey)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointermove', onPointerMove)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel)
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave)
      clearHover()
      updateRef.current = null
      centerCameraRef.current = null
      latestRef.current.onShipReady(false)
      mixer?.stopAllAction()
      rifleMixer?.stopAllAction()
      for (const group of agents.values()) for (const agent of group) disposeAgent(agent)
      if (alien && mixer) mixer.uncacheRoot(alien)
      for (const [native, data] of nativeData) removeNativeDetail(native, data)
      for (const [zombie, data] of zombieData) removeNativeDetail(zombie, data)
      if (model) disposeObject(model)
      if (nativeDeathModel) disposeObject(nativeDeathModel)
      bloodstains.dispose()
      disposeObject(scene)
      hoverBorder.geometry.dispose()
      hoverBorder.material.dispose()
      if (nativeModel) disposeObject(nativeModel)
      for (const asset of specialAssets.values()) disposeObject(asset.model)
      if (sceneryModel) disposeObject(sceneryModel)
      for (const asset of droneAssets.values()) disposeObject(asset.model)
      if (rifle && !rifle.parent) disposeObject(rifle)
      nativeRingGeometry.dispose()
      nativeRingMaterial.dispose()
      nativeShadowGeometry.dispose()
      nativeShadowMaterial.dispose()
      for (const material of Object.values(zombieMaterials)) material.dispose()
      for (const material of walkMaterials.values()) material.dispose()
      glowTexture.dispose()
      nativePickGeometry.dispose()
      specialPickGeometry.dispose()
      nativePickMaterial.dispose()
      alienShadowGeometry.dispose()
      alienShadowMaterial.dispose()
      droneShadowMaterial.dispose()
      gradient.dispose()
      renderer.dispose()
      hologram.removeFromParent()
      shipUpgradeMarker.removeFromParent()
      cssRenderer.domElement.remove()
      renderer.domElement.remove()
    }
  }, [hologramElement])

  return (
    <div className="planet-scene">
      <div ref={containerRef} className="planet-canvas" />
      {mobileMenu
        ? <div className="mobile-hologram-surface">{children}</div>
        : createPortal(children, hologramElement)}
      {error && <p className="scene-error" role="alert">{error}</p>}
    </div>
  )
}

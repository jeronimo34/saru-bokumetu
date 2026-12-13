import { CanvasTexture, Group, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three'

const TILES_PER_SIDE = 8
const TILE_PIXELS = 256
const COHORT_INTERVAL = 5
const FADE_START = 45
const CLEAR_AFTER = 60
const BLOOD_PATTERNS = [
  {
    start: [-0.49, -0.07],
    curves: [
      [-0.57, -0.29, -0.29, -0.47, -0.05, -0.4],
      [0.13, -0.55, 0.38, -0.38, 0.4, -0.22],
      [0.63, -0.1, 0.5, 0.11, 0.36, 0.17],
      [0.32, 0.4, 0.09, 0.42, -0.09, 0.34],
      [-0.31, 0.43, -0.52, 0.26, -0.49, -0.07],
    ],
    drops: [[0.64, 0.31, 0.1], [-0.64, 0.32, 0.075], [0.25, -0.64, 0.065]],
  },
  {
    start: [-0.61, -0.12],
    curves: [
      [-0.55, -0.31, -0.32, -0.3, -0.15, -0.27],
      [0.06, -0.43, 0.22, -0.29, 0.31, -0.21],
      [0.56, -0.2, 0.67, -0.02, 0.49, 0.11],
      [0.37, 0.31, 0.1, 0.23, -0.03, 0.26],
      [-0.25, 0.4, -0.61, 0.23, -0.61, -0.12],
    ],
    drops: [[0.7, 0.18, 0.075], [-0.52, 0.39, 0.09], [0.03, -0.52, 0.06]],
  },
  {
    start: [-0.39, -0.3],
    curves: [
      [-0.24, -0.4, -0.12, -0.31, 0, -0.54],
      [0.12, -0.32, 0.27, -0.41, 0.37, -0.25],
      [0.32, -0.1, 0.57, -0.02, 0.47, 0.1],
      [0.27, 0.18, 0.29, 0.42, 0.08, 0.38],
      [-0.03, 0.29, -0.17, 0.51, -0.28, 0.28],
      [-0.25, 0.14, -0.57, 0.1, -0.39, -0.3],
    ],
    drops: [[-0.65, -0.19, 0.07], [0.53, 0.36, 0.09], [0.12, 0.65, 0.065]],
  },
] as const

export function createBloodstains(mapSize: number, clock = () => performance.now() / 1000, random = Math.random) {
  const object = new Group()
  object.name = 'bloodstains'
  const tileSize = mapSize / TILES_PER_SIDE
  const pixelsPerUnit = TILE_PIXELS / tileSize
  const geometry = new PlaneGeometry(tileSize, tileSize)
  geometry.rotateX(-Math.PI / 2)
  type Tile = {
    context: CanvasRenderingContext2D
    texture: CanvasTexture
    material: MeshBasicMaterial
    mesh: Mesh<PlaneGeometry, MeshBasicMaterial>
    createdAt: number
  }
  const tiles = new Map<string, Tile>()

  function getTile(x: number, z: number, now: number) {
    const cohort = Math.floor(now / COHORT_INTERVAL)
    const key = `${z * TILES_PER_SIDE + x}:${cohort}`
    const existing = tiles.get(key)
    if (existing) return existing
    const canvas = document.createElement('canvas')
    canvas.width = TILE_PIXELS
    canvas.height = TILE_PIXELS
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('地面の跡のテクスチャを初期化できませんでした')
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = LinearFilter
    const material = new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
    const mesh = new Mesh(geometry, material)
    mesh.position.set(-mapSize / 2 + (x + 0.5) * tileSize, 0.095, -mapSize / 2 + (z + 0.5) * tileSize)
    object.add(mesh)
    const tile = { context, texture, material, mesh, createdAt: now }
    tiles.set(key, tile)
    return tile
  }

  function update() {
    if (tiles.size === 0) return
    const now = clock()
    for (const [key, tile] of tiles) {
      const age = now - tile.createdAt
      if (age >= CLEAR_AFTER) {
        object.remove(tile.mesh)
        tile.texture.dispose()
        tile.material.dispose()
        tiles.delete(key)
      } else {
        const progress = Math.max(0, (age - FADE_START) / (CLEAR_AFTER - FADE_START))
        tile.material.opacity = 1 - progress ** 2
      }
    }
  }

  function drawOnTiles(position: Vector3, extent: number, draw: (context: CanvasRenderingContext2D) => void) {
    const now = clock()
    const tileIndex = (coordinate: number) => Math.floor((coordinate + mapSize / 2) / tileSize)
    const minX = Math.max(0, tileIndex(position.x - extent))
    const maxX = Math.min(TILES_PER_SIDE - 1, tileIndex(position.x + extent))
    const minZ = Math.max(0, tileIndex(position.z - extent))
    const maxZ = Math.min(TILES_PER_SIDE - 1, tileIndex(position.z + extent))
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const tile = getTile(x, z, now)
        const { context, texture } = tile
        const left = -mapSize / 2 + x * tileSize
        const top = -mapSize / 2 + z * tileSize
        context.save()
        context.translate((position.x - left) * pixelsPerUnit, (position.z - top) * pixelsPerUnit)
        context.scale(pixelsPerUnit, pixelsPerUnit)
        draw(context)
        context.restore()
        texture.needsUpdate = true
      }
    }
  }

  function add(position: Vector3, size: number, rotation: number) {
    const pattern = BLOOD_PATTERNS[Math.floor(random() * BLOOD_PATTERNS.length)]
    drawOnTiles(position, size * 0.9, (context) => {
      context.rotate(rotation)
      context.scale(size, size)
      context.fillStyle = 'rgba(242, 115, 171, 0.75)'
      context.beginPath()
      context.moveTo(pattern.start[0], pattern.start[1])
      for (const curve of pattern.curves) context.bezierCurveTo(curve[0], curve[1], curve[2], curve[3], curve[4], curve[5])
      context.fill()
      for (const [dx, dz, radius] of pattern.drops) {
        context.beginPath()
        context.ellipse(dx, dz, radius, radius * 0.8, 0, 0, Math.PI * 2)
        context.fill()
      }
    })
  }

  function addScorch(position: Vector3, radius: number) {
    drawOnTiles(position, radius, (context) => {
      context.scale(radius, radius)
      const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1)
      gradient.addColorStop(0, 'rgba(35, 29, 24, 0.7)')
      gradient.addColorStop(0.55, 'rgba(55, 43, 32, 0.48)')
      gradient.addColorStop(1, 'rgba(55, 43, 32, 0)')
      context.fillStyle = gradient
      context.beginPath()
      context.arc(0, 0, 1, 0, Math.PI * 2)
      context.fill()
    })
  }

  function dispose() {
    object.removeFromParent()
    geometry.dispose()
    for (const { texture, material } of tiles.values()) {
      texture.dispose()
      material.dispose()
    }
    tiles.clear()
  }

  return { object, add, addScorch, update, dispose }
}

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import IconCom from '../iconCom/iconCom'
import './roomView.css'

// The cold store in 3D, with three.js. We look from outside, or we go inside and walk.
// 1. The pictures we paint on the things   2. buildRoom: the walls, the floor, the door
// 3. fillRoom: the pallets                 4. startScene: the camera and the finger   5. RoomView: the component
// Everything is in meters. In 3D x goes right, y goes up, and z goes to the door. 0, 0, 0 is the middle of the floor.

const PALLET = [1.2, 1.0] // a pallet from above
const GAP = 0.07 // between two pallets, for the cold air, when we count how many fit
const LINE = 0.08 // the black line between two sections
const TALL = 1.45 // a pallet with its cartons
const TON = 1 // a full pallet carries about 1 ton
const DOOR = 2.4
const EYES = 1.65 // we walk with our eyes at this height
const colors = { blue: 0x2b6cd4, black: 0x14171c, red: 0x96181b, white: 0xffffff }
const tonsOf = (lot) => (lot.cartons * lot.kg) / 1000
const isCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------- 1. The pictures ----------

// A normal 2D drawing that we put on a 3D thing
function paint(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  picture.anisotropy = 8 // sharp from the side too
  return picture
}

// A carton: its side on the left half of the picture, its top on the right half
const paintCarton = (ink) => paint(512, 256, (pen) => {
  pen.fillStyle = '#f7f9fd'
  pen.fillRect(0, 0, 512, 256)
  pen.fillStyle = ink
  pen.fillRect(0, 196, 256, 34)
  pen.beginPath() // a small fish
  pen.ellipse(72, 96, 40, 22, 0, 0, 7)
  pen.moveTo(104, 96)
  pen.lineTo(134, 74)
  pen.lineTo(134, 118)
  pen.fill()
  pen.globalAlpha = 0.65 // the label
  for (const [y, wide] of [[66, 76], [86, 76], [106, 50], [126, 64]]) pen.fillRect(158, y, wide, 9)
  pen.globalAlpha = 1
  pen.fillStyle = '#dfe5ef' // the tape on the top
  pen.fillRect(256, 106, 256, 44)
  pen.fillRect(116, 0, 24, 40)
  pen.strokeStyle = 'rgba(20, 40, 80, 0.5)' // dark between the cartons
  pen.lineWidth = 9
  pen.strokeRect(0, 0, 256, 256)
  pen.strokeRect(256, 0, 256, 256)
})

// The panels of a wall: one line each 1.2 m, and a blue rail that protects it from the pallets
const paintWall = () => paint(128, 512, (pen) => {
  const light = pen.createLinearGradient(0, 0, 0, 512)
  light.addColorStop(0, '#ffffff')
  light.addColorStop(1, '#dbe6f6')
  pen.fillStyle = light
  pen.fillRect(0, 0, 128, 512)
  pen.fillStyle = 'rgba(60, 90, 140, 0.35)'
  pen.fillRect(0, 0, 2, 512)
  pen.fillStyle = '#2b6cd4'
  pen.fillRect(0, 478, 128, 34)
})

const paintFan = () => paint(256, 256, (pen) => {
  pen.fillStyle = '#e8eef8'
  pen.fillRect(0, 0, 256, 256)
  pen.translate(128, 128)
  pen.fillStyle = '#16305f'
  pen.beginPath()
  pen.arc(0, 0, 112, 0, 7)
  pen.fill()
  pen.fillStyle = '#9db9e2'
  for (let i = 0; i < 5; i++) {
    pen.rotate((Math.PI * 2) / 5)
    pen.beginPath()
    pen.ellipse(52, 14, 48, 22, 0.5, 0, 7)
    pen.fill()
  }
  pen.fillStyle = 'white'
  pen.beginPath()
  pen.arc(0, 0, 20, 0, 7)
  pen.fill()
})

// The floor, seen from above: concrete, a thin black line around each section with its name, and the arrow of the door
function paintFloor(room, sections) {
  const M = Math.min(70, 2048 / Math.max(room.width, room.length)) // pixels for each meter
  return paint(room.width * M, room.length * M, (pen, wide, high) => {
    pen.fillStyle = '#c3cfdf'
    pen.fillRect(0, 0, wide, high)
    for (let i = 0; i < 9000; i++) {
      pen.fillStyle = i % 2 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(40, 60, 100, 0.05)'
      const spot = Math.random() * 0.25 * M
      pen.fillRect(Math.random() * wide, Math.random() * high, spot, spot)
    }
    pen.scale(M, M)
    pen.textAlign = 'center'
    pen.textBaseline = 'middle'
    for (const { x, y, width, length, code } of sections) {
      const top = room.length - y - length
      pen.fillStyle = 'rgba(255, 255, 255, 0.28)'
      pen.fillRect(x, top, width, length)
      pen.strokeStyle = '#14171c'
      pen.lineWidth = 0.06
      pen.strokeRect(x, top, width, length)
      pen.fillStyle = '#2b6cd4'
      pen.font = `600 ${Math.min(length * 0.6, (width * 1.2) / Math.max(1.4, code.length))}px Barlow, sans-serif`
      pen.fillText(code, x + width / 2, top + length / 2)
    }
    pen.translate(room.door + DOOR / 2, room.length - 0.25)
    pen.fillStyle = '#2b6cd4'
    pen.beginPath()
    for (const [x, y] of [[0, -1.1], [0.45, -0.6], [0.16, -0.6], [0.16, 0], [-0.16, 0], [-0.16, -0.6], [-0.45, -0.6]]) pen.lineTo(x, y)
    pen.fill()
  })
}

// ---------- 2. The room ----------

const box = (wide, high, long, material, x, y, z) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(wide, high, long), material)
  mesh.position.set(x, y, z)
  return mesh
}

// The walls, the ceiling, the lamps, the coolers and the door. We see a wall only from the inside,
// so the walls between us and the cartons disappear by themselves
function buildRoom({ width, length, height, door }) {
  const group = new THREE.Group()
  const inside = new THREE.Group() // the ceiling and the lamps: from outside they would hide the room
  const wallPicture = paintWall()
  const plain = (color, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough })
  const [white, blue, black] = [plain(0xf2f6fc), plain(colors.blue), plain(colors.black, 0.4)]

  const wall = (wide, high, x, y, z, turn) => {
    const picture = wallPicture.clone()
    picture.wrapS = THREE.RepeatWrapping
    picture.repeat.set(wide / 1.2, 1)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshStandardMaterial({ map: picture, roughness: 0.45 }))
    mesh.position.set(x, y, z)
    mesh.rotation.y = turn
    group.add(mesh)
  }
  const doorHigh = Math.min(3, height - 0.2)
  const doorX = door + DOOR / 2 - width / 2 // the middle of the door
  const right = width - door - DOOR // the wall on the right of the door
  wall(width, height, 0, height / 2, -length / 2, 0)
  wall(length, height, -width / 2, height / 2, 0, Math.PI / 2)
  wall(length, height, width / 2, height / 2, 0, -Math.PI / 2)
  if (door > 0) wall(door, height, door / 2 - width / 2, height / 2, length / 2, Math.PI)
  if (right > 0) wall(right, height, width / 2 - right / 2, height / 2, length / 2, Math.PI)
  wall(DOOR, height - doorHigh, doorX, (height + doorHigh) / 2, length / 2, Math.PI)

  // The foot of the walls always stays, so we see where the room ends
  group.add(box(width + 0.3, 0.25, 0.15, blue, 0, 0.12, -length / 2 - 0.08))
  for (const side of [-1, 1]) group.add(box(0.15, 0.25, length, blue, side * (width / 2 + 0.08), 0.12, 0))
  if (door > 0) group.add(box(door, 0.25, 0.15, blue, door / 2 - width / 2, 0.12, length / 2 + 0.08))
  if (right > 0) group.add(box(right, 0.25, 0.15, blue, width / 2 - right / 2, 0.12, length / 2 + 0.08))

  // The door: a black frame, plastic curtains, and the light that comes in from outside
  for (const side of [-1, 1]) group.add(box(0.14, doorHigh, 0.3, black, doorX + (side * DOOR) / 2, doorHigh / 2, length / 2))
  group.add(box(DOOR + 0.14, 0.18, 0.3, black, doorX, doorHigh, length / 2))
  const plastic = new THREE.MeshStandardMaterial({ color: 0xdcebff, transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide })
  for (let i = 0; i < 8; i++) {
    if (i > 1 && i < 6) continue // open in the middle
    group.add(box(0.26, doorHigh - 0.1, 0.02, plastic, doorX - DOOR / 2 + 0.2 + i * 0.285, doorHigh / 2, length / 2 + (i % 2) * 0.04))
  }
  const outside = new THREE.Mesh(new THREE.CircleGeometry(4, 40, Math.PI * 1.18, Math.PI * 0.64), new THREE.MeshBasicMaterial({
    map: paint(256, 256, (pen) => {
      const light = pen.createRadialGradient(128, 128, 0, 128, 128, 128)
      light.addColorStop(0, 'rgba(255, 255, 255, 0.95)')
      light.addColorStop(1, 'rgba(255, 255, 255, 0)')
      pen.fillStyle = light
      pen.fillRect(0, 0, 256, 256)
    }),
    transparent: true,
  }))
  outside.rotation.x = -Math.PI / 2
  outside.position.set(doorX, 0.01, length / 2 + 0.16)
  group.add(outside)

  // The coolers on the end wall, high, so the cold air goes over the pallets
  const fan = new THREE.MeshStandardMaterial({ map: paintFan(), roughness: 0.5 })
  const coolers = new THREE.Group()
  const count = Math.max(1, Math.min(4, Math.round(width / 7)))
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count - 0.5) * width
    const wide = Math.min(3, width / count - 0.4)
    coolers.add(box(wide, 0.9, 0.7, white, x, height - 0.75, -length / 2 + 0.5))
    for (let j = 0; j < 3; j++) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(wide / 3 - 0.04, 0.84), fan)
      face.position.set(x + (j - 1) * (wide / 3), height - 0.75, -length / 2 + 0.86)
      coolers.add(face)
    }
  }
  group.add(coolers)

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshBasicMaterial({ color: 0xdfe9f7 }))
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.y = height
  inside.add(ceiling)
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff })
  for (let z = -length / 2 + 2; z < length / 2 - 1; z += 4) {
    for (let x = -width / 2 + 2; x < width / 2 - 1; x += 4.5) inside.add(box(0.16, 0.06, 2, lamp, x, height - 0.05, z))
  }
  group.add(inside)
  return { group, inside, coolers }
}

// ---------- 3. The pallets ----------

// One pallet with 4 layers of cartons, each layer turned. We build it once and the phone repeats it, so 1,000 pallets are fast
function makeLoad() {
  const parts = []
  for (let layer = 0; layer < 4; layer++) {
    const [across, along] = layer % 2 ? [3, 3] : [2, 4]
    for (let i = 0; i < across * along; i++) {
      const [wide, long] = [PALLET[0] / across, PALLET[1] / along]
      const part = new THREE.BoxGeometry(wide - 0.012, 0.315, long - 0.012)
      // The top uses the right half of the picture, the sides use the left half
      const uv = part.attributes.uv
      for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) / 2 + (k >= 8 && k < 16 ? 0.5 : 0))
      const shade = (0.84 + layer * 0.045) * (0.95 + Math.random() * 0.05) // darker near the floor
      part.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(shade), 3))
      part.translate(
        ((i % across) + 0.5) * wide - PALLET[0] / 2 + (Math.random() - 0.5) * 0.02, 0.15 + (layer + 0.5) * 0.32,
        (Math.floor(i / across) + 0.5) * long - PALLET[1] / 2 + (Math.random() - 0.5) * 0.02,
      )
      parts.push(part)
    }
  }
  return mergeGeometries(parts)
}

function makePallet() {
  const parts = []
  for (let i = 0; i < 5; i++) parts.push(new THREE.BoxGeometry(PALLET[0], 0.025, 0.14).translate(0, 0.135, (i - 2) * 0.215))
  for (const x of [-0.52, 0, 0.52]) parts.push(new THREE.BoxGeometry(0.12, 0.12, PALLET[1]).translate(x, 0.06, 0))
  return mergeGeometries(parts)
}

// How many pallets fit in a section: we try the pallet in both directions and take the one that fits more
function layOut(section, height) {
  const stacks = Math.max(...[PALLET, [PALLET[1], PALLET[0]]].map(([wide, long]) =>
    Math.max(1, Math.floor((section.width - 0.1 + GAP) / (wide + GAP))) * Math.max(1, Math.floor((section.length - 0.1 + GAP) / (long + GAP)))))
  const levels = Math.max(1, Math.min(4, Math.floor((height - 0.5) / TALL))) // 0.5 m stays free under the ceiling
  return { levels, fits: stacks * levels }
}

// The places of the stacks on the floor of a section. They fill it from side to side, so the goods touch the wall
// and the next section. For that, each pallet is drawn a little bigger or smaller
function floorOf(section) {
  const ways = [PALLET, [PALLET[1], PALLET[0]]].map(([wide, long], turned) => {
    const across = Math.max(1, Math.round(section.width / wide))
    const along = Math.max(1, Math.round(section.length / long))
    const [cellX, cellY] = [section.width / across, section.length / along]
    return { across, along, cellX, cellY, turned, stacks: across * along, change: Math.abs(Math.log(cellX / wide)) + Math.abs(Math.log(cellY / long)) }
  })
  return ways[1].change < ways[0].change ? ways[1] : ways[0]
}

// How many stacks each lot gets. The goods cover the floor first, then they go up, so a section has no empty strip.
// A lot is about 1 pallet for each ton, and it starts a new stack, so no lot hides under another one
function shareFloor(section, height) {
  const { stacks } = floorOf(section)
  const { levels } = layOut(section, height)
  const lots = (section.lots ?? []).slice(0, stacks) // the list under the room shows them all
  let part = 1 // if they don't all fit, we show fewer of each
  const countOf = (lot) => Math.max(1, Math.ceil(tonsOf(lot) * part / TON))
  while (part > 0.02 && lots.reduce((sum, lot) => sum + Math.ceil(countOf(lot) / levels), 0) > stacks) part *= 0.9

  const shares = lots.map((lot) => ({ lot, count: countOf(lot), stacks: Math.ceil(countOf(lot) / levels) }))
  let free = stacks - shares.reduce((sum, share) => sum + share.stacks, 0)
  while (free > 0) { // the next free place goes to the lot with the highest stacks
    const highest = shares.filter((share) => share.stacks < share.count).sort((a, b) => b.count / b.stacks - a.count / a.stacks)[0]
    if (!highest) break
    highest.stacks += 1
    free -= 1
  }
  return shares
}

// The height of the goods of a section, in meters
const tallOf = (section, height) => Math.max(0, ...shareFloor(section, height).map(({ count, stacks }) => Math.ceil(count / stacks))) * TALL

// What is next to each side of a section? 2 = a section with goods, 1 = the wall, 0 = nothing
function sidesOf(section, sections, room) {
  const same = (a, b) => Math.abs(a - b) < 0.01
  const [left, right, front, back] = [section.x, section.x + section.width, section.y, section.y + section.length]
  const goods = sections.filter((item) => item !== section && item.cartons > 0)
  const besideX = goods.filter((item) => item.y < back - 0.01 && item.y + item.length > front + 0.01)
  const besideY = goods.filter((item) => item.x < right - 0.01 && item.x + item.width > left + 0.01)
  const score = (hasGoods, isWall) => (hasGoods ? 2 : isWall ? 1 : 0)
  return {
    left: score(besideX.some((item) => same(item.x + item.width, left)), same(left, 0)),
    right: score(besideX.some((item) => same(item.x, right)), same(right, room.width)),
    front: score(besideY.some((item) => same(item.y + item.length, front)), same(front, 0)),
    back: score(besideY.some((item) => same(item.y, back)), same(back, room.length)),
  }
}

// Where each pallet stands
function placePallets(room, sections) {
  const pallets = []
  sections.forEach((section, index) => {
    const { across, along, cellX, cellY, turned, stacks } = floorOf(section)
    const sides = sidesOf(section, sections, room)
    let stack = 0
    for (const { lot, count, stacks: own } of shareFloor(section, room.height)) {
      for (let i = 0; i < count; i++) {
        const spot = stack + (i % own) // one on each stack, then the next level
        if (spot >= stacks) continue
        // we start from the side that touches something, so a few pallets are not in the middle of nothing
        const column = sides.right > sides.left ? across - 1 - (spot % across) : spot % across
        const row = sides.front > sides.back ? Math.floor(spot / across) : along - 1 - Math.floor(spot / across)
        const x = section.x + (column + 0.5) * cellX - room.width / 2
        const z = room.length / 2 - section.y - (row + 0.5) * cellY
        const from = Math.floor(i / own) * TALL
        pallets.push({
          index, lot, x, y: from, z, turned, cellX, cellY,
          area: new THREE.Box3(new THREE.Vector3(x - cellX / 2, from, z - cellY / 2), new THREE.Vector3(x + cellX / 2, from + TALL, z + cellY / 2)),
        })
      }
      stack += own
    }
  })
  return pallets
}

// The thin black line between the goods of two sections: [x, z, wide, long, high] of each piece.
// It is as high as the lower goods there, so it never covers the cartons
function placeLines(pallets) {
  const stacks = new Map() // the highest pallet of each stack
  for (const pallet of pallets) {
    const key = `${pallet.index} ${pallet.x} ${pallet.z}`
    if (!(stacks.get(key)?.y > pallet.y)) stacks.set(key, pallet)
  }
  const all = [...stacks.values()]
  const lines = []
  for (const a of all) {
    for (const b of all) {
      if (a.index === b.index) continue
      const high = Math.min(a.area.max.y, b.area.max.y) + 0.02
      const [fromX, toX] = [Math.max(a.area.min.x, b.area.min.x), Math.min(a.area.max.x, b.area.max.x)]
      const [fromZ, toZ] = [Math.max(a.area.min.z, b.area.min.z), Math.min(a.area.max.z, b.area.max.z)]
      if (Math.abs(a.area.max.x - b.area.min.x) < 0.01 && toZ - fromZ > 0.01) lines.push([a.area.max.x, (fromZ + toZ) / 2, LINE, toZ - fromZ, high])
      if (Math.abs(a.area.max.z - b.area.min.z) < 0.01 && toX - fromX > 0.01) lines.push([(fromX + toX) / 2, a.area.max.z, toX - fromX, LINE, high])
    }
  }
  return lines
}

// ---------- 4. The scene ----------

function startScene(canvas, onMove) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false // nothing moves in the room, so the shadows are drawn once
  const world = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400)
  camera.position.set(0, 60, 60)
  world.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  world.environmentIntensity = 0.55
  world.add(new THREE.HemisphereLight(0xffffff, 0xaec4e6, 1))
  const lamp = new THREE.DirectionalLight(0xffffff, 1.7)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(2048, 2048)
  lamp.shadow.bias = -0.0006
  lamp.shadow.normalBias = 0.03
  lamp.shadow.radius = 4
  world.add(lamp, lamp.target)
  const fog = new THREE.Fog(0xdce9fa, 14, 75) // the cold air inside
  const air = new THREE.Color(0xdce9fa)

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.maxPolarAngle = 1.42 // never from under the floor
  controls.minDistance = 3
  controls.maxDistance = 160
  canvas.style.touchAction = 'pan-y' // on a phone, up and down still scrolls the page, two fingers zoom

  const loadShape = makeLoad()
  const palletShape = makePallet()
  const shapes = Object.fromEntries(['blue', 'black', 'red'].map((name) => [name, new THREE.MeshStandardMaterial({
    map: paintCarton('#' + colors[name].toString(16).padStart(6, '0')), vertexColors: true, roughness: 0.7,
  })]))
  const plasticBlue = new THREE.MeshStandardMaterial({ color: 0x1f55b0, roughness: 0.55 })
  const lineShape = new THREE.BoxGeometry(1, 1, 1)
  const lineBlack = new THREE.MeshBasicMaterial({ color: colors.black })
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: colors.blue, transparent: true, opacity: 0.55 }))
  mark.rotation.x = -Math.PI / 2
  world.add(mark)

  let room = null
  let sections = []
  let built = null // the walls
  let floor = null
  let loads = [] // the groups of pallets on the screen
  let pallets = []
  let chosen = -1
  let lotId = null
  let walking = false // true = we are inside
  let look = { turn: 0, tilt: 0 } // where our eyes look, when we walk
  let steps = { front: 0, side: 0 } // the buttons and the keys we hold
  let goTo = null // the place on the floor we walk to
  let flight = null // the camera flies from one place to another
  let frame = 0
  let last = 0

  const again = () => {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  controls.addEventListener('change', again)

  const clean = (thing) => {
    thing?.traverse((item) => {
      item.geometry?.dispose()
      item.material?.map?.dispose()
      item.material?.dispose()
    })
    if (thing) world.remove(thing)
  }

  const fly = (position, target, after) => {
    flight = { position, target, after, from: camera.position.clone(), look: controls.target.clone(), start: performance.now() }
    controls.enabled = false
    goTo = null
    again()
  }

  // From this direction, how far must we stand to see all of it?
  const stand = (middle, size, direction) => {
    const half = Math.tan((42 * Math.PI) / 360)
    const front = direction.clone().negate()
    const side = new THREE.Vector3(0, 1, 0).cross(direction).normalize()
    const up = direction.clone().cross(side)
    let away = 0
    for (let i = 0; i < 8; i++) {
      const corner = new THREE.Vector3(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).multiply(size).multiplyScalar(0.5)
      const need = Math.max(Math.abs(corner.dot(side)) / camera.aspect, Math.abs(corner.dot(up))) / half
      away = Math.max(away, need * 1.05 - corner.dot(front))
    }
    return middle.clone().addScaledVector(direction, away)
  }

  // The first view: from the door, up. On a phone we stand more in front of it, so the room fills the screen
  const goOutside = () => {
    const turn = camera.aspect < 1 ? 0.3 : Math.min(1.1, 0.35 + (room.length / room.width) * 0.4) // a long room lies across a wide screen
    const direction = new THREE.Vector3(Math.sin(turn), camera.aspect < 1 ? 1.2 : 0.72, Math.cos(turn)).normalize()
    const middle = new THREE.Vector3(0, room.height * 0.25, 0.6)
    const size = new THREE.Vector3(room.width, room.height * 0.8, room.length + 1.5)
    fly(stand(middle, size, direction), middle)
  }

  // Through the door, then we stand behind it
  const goInside = () => {
    const x = room.door + DOOR / 2 - room.width / 2
    const z = room.length / 2
    walking = true
    steps = { front: 0, side: 0 } // a key we held when we went outside
    canvas.style.touchAction = 'none' // inside, the finger only looks around
    fly(new THREE.Vector3(x, EYES, z + 2.5), new THREE.Vector3(x, 1.4, z - 6), () => {
      fly(new THREE.Vector3(x, EYES, z - 0.9), new THREE.Vector3(x, 1.4, z - 6))
    })
  }

  // Closer to one section, from the side we are on now
  const goNear = (section) => {
    const middle = new THREE.Vector3(section.x + section.width / 2 - room.width / 2, 1.2, room.length / 2 - section.y - section.length / 2)
    const direction = camera.position.clone().sub(controls.target).normalize()
    direction.y = Math.max(direction.y, 0.5)
    fly(stand(middle, new THREE.Vector3(section.width + 2.5, 4, section.length + 2.5), direction.normalize()), middle)
  }

  // Can we stand here? Not in a wall, and not in the pallets
  const isFree = (x, z) => {
    if (Math.abs(x) > room.width / 2 - 0.35 || Math.abs(z) > room.length / 2 - 0.35) return false
    return !pallets.some(({ area }) => area.min.y === 0
      && x > area.min.x - 0.3 && x < area.max.x + 0.3 && z > area.min.z - 0.3 && z < area.max.z + 0.3)
  }

  // The section next to this place, up to 3 m. The one we look at comes before the one behind us
  const besideOf = (x, y, way) => {
    const farFrom = (item) => {
      const [left, up] = [Math.min(Math.max(x, item.x), item.x + item.width) - x, Math.min(Math.max(y, item.y), item.y + item.length) - y]
      return Math.hypot(left, up) - (left * way.x - up * way.z) * 0.9
    }
    return sections.filter((item) => farFrom(item) < 0.6).sort((a, b) => farFrom(a) - farFrom(b))[0]
  }

  // Inside, in front of this section: the best free place around it, and we look at it
  const goBeside = (section) => {
    const x = section.x + section.width / 2 - room.width / 2
    const z = room.length / 2 - section.y - section.length / 2
    let best = null
    for (let i = 0; i < 900; i++) {
      const spot = [x + ((i % 30) / 29 - 0.5) * (section.width + 7), z + (Math.floor(i / 30) / 29 - 0.5) * (section.length + 7)]
      const away = Math.max(Math.abs(spot[0] - x) - section.width / 2, Math.abs(spot[1] - z) - section.length / 2)
      if (away < 0.5 || !isFree(...spot)) continue
      const way = new THREE.Vector3(x - spot[0], 0, z - spot[1]).normalize()
      const isHidden = besideOf(spot[0] + room.width / 2, room.length / 2 - spot[1], way) !== section // another section is nearer
      const score = Math.abs(away - 2.6) * 3 + Math.hypot(spot[0] - x, spot[1] - z) + (isHidden ? 20 : 0) // 2.6 m from it, so we see all of it
      if (!best || score < best.score) best = { spot, score }
    }
    if (best) fly(new THREE.Vector3(best.spot[0], EYES, best.spot[1]), new THREE.Vector3(x, 1.3, z))
  }

  const eyesFrom = (position, target) => {
    const way = target.clone().sub(position)
    look = { turn: Math.atan2(-way.x, -way.z), tilt: Math.atan2(way.y, Math.hypot(way.x, way.z)) }
  }

  const walk = (seconds) => {
    let [x, z] = [0, 0]
    const [sin, cos] = [Math.sin(look.turn), Math.cos(look.turn)]
    if (steps.front || steps.side) {
      goTo = null
      x = (-sin * steps.front + cos * steps.side) * 3 * seconds
      z = (-cos * steps.front - sin * steps.side) * 3 * seconds
    } else if (goTo) {
      const [left, front] = [goTo.x - camera.position.x, goTo.z - camera.position.z]
      const far = Math.hypot(left, front)
      const step = Math.min(far, Math.max(1.2, far * 2) * seconds)
      if (far < 0.05) goTo = null
      else [x, z] = [(left / far) * step, (front / far) * step]
    }
    // each direction alone, so we slide along the pallets and we don't stick to them
    const old = camera.position.clone()
    if (isFree(old.x + x, old.z)) camera.position.x += x
    if (isFree(camera.position.x, old.z + z)) camera.position.z += z
    if (goTo && camera.position.distanceTo(old) < 0.001) goTo = null
    camera.rotation.set(look.tilt, look.turn, 0, 'YXZ')
    return Boolean(goTo || steps.front || steps.side)
  }

  function draw(time) {
    frame = 0
    if (!room || !canvas.clientWidth) return
    const seconds = Math.min(0.05, (time - last) / 1000)
    last = time
    let more

    if (flight) {
      const t = isCalm() ? 1 : Math.min(1, (time - flight.start) / 1100)
      const soft = t * t * (3 - 2 * t)
      camera.position.lerpVectors(flight.from, flight.position, soft)
      controls.target.lerpVectors(flight.look, flight.target, soft)
      camera.lookAt(controls.target)
      more = t < 1 || walking // maybe a walk button is pressed already
      if (t === 1) {
        const { after } = flight
        flight = null
        controls.enabled = !walking
        if (walking) eyesFrom(camera.position, controls.target)
        after?.()
      }
    } else if (walking) more = walk(seconds)
    else more = controls.update()

    if (camera.fov !== (walking ? 62 : 42)) {
      camera.fov = walking ? 62 : 42 // inside, our eyes see wider
      camera.updateProjectionMatrix()
    }
    built.inside.visible = walking && !flight
    built.coolers.visible = camera.position.z > -room.length / 2
    world.fog = walking ? fog : null
    world.background = walking && !flight ? air : null
    renderer.render(world, camera)
    const way = camera.getWorldDirection(new THREE.Vector3())
    const [x, y] = [camera.position.x + room.width / 2, room.length / 2 - camera.position.z]
    onMove({ camera, walking, turn: Math.atan2(way.x, -way.z), x, y, beside: besideOf(x, y, way) })
    if (more) again()
  }

  // The blue lot, and the blue floor of the chosen section
  const showChosen = () => {
    const section = sections[chosen]
    mark.visible = Boolean(section)
    if (section) {
      mark.scale.set(section.width, section.length, 1)
      mark.position.set(section.x + section.width / 2 - room.width / 2, 0.02, room.length / 2 - section.y - section.length / 2)
    }
    const color = new THREE.Color()
    for (const load of loads) {
      if (!load.pallets) continue
      load.pallets.forEach((pallet, i) => {
        load.setColorAt(i, color.set(pallet.index === chosen && pallet.lot.id === lotId ? 0x7fb0ff : 0xffffff))
      })
      if (load.instanceColor) load.instanceColor.needsUpdate = true
    }
    again()
  }

  return {
    // The size of the room or its sections changed
    load(newRoom, newSections) {
      const isNew = !room || ['width', 'length', 'height', 'door'].some((key) => room[key] !== newRoom[key])
      const isFirst = !room
      room = newRoom
      sections = newSections
      if (isNew) {
        clean(built?.group)
        built = buildRoom(room)
        world.add(built.group)
        const far = Math.max(room.width, room.length) / 2 + 3
        lamp.position.set(room.width * 0.25, room.height + far, room.length * 0.3)
        Object.assign(lamp.shadow.camera, { left: -far, right: far, top: far, bottom: -far, near: 0.5, far: far * 3 + room.height })
        lamp.shadow.camera.updateProjectionMatrix()
      }

      clean(floor)
      floor = new THREE.Mesh(new THREE.PlaneGeometry(room.width, room.length), new THREE.MeshStandardMaterial({ map: paintFloor(room, sections), roughness: 0.32 }))
      floor.rotation.x = -Math.PI / 2
      floor.receiveShadow = true
      world.add(floor)

      loads.forEach((load) => {
        world.remove(load)
        load.dispose()
      })
      pallets = placePallets(room, sections)
      loads = []
      const place = new THREE.Object3D()
      const add = (shape, material, list) => {
        const group = new THREE.InstancedMesh(shape, material, list.length)
        list.forEach(({ x, y, z, turned, cellX, cellY }, i) => {
          place.position.set(x, y, z)
          place.scale.set((turned ? cellY : cellX) / PALLET[0], 1, (turned ? cellX : cellY) / PALLET[1])
          place.rotation.y = (turned ? Math.PI / 2 : 0) + (i % 2) * Math.PI // each second one is turned, so they are not all the same
          place.updateMatrix()
          group.setMatrixAt(i, place.matrix)
        })
        group.castShadow = true
        group.receiveShadow = true
        world.add(group)
        loads.push(group)
        return group
      }
      // The print on the cartons: red = expired, black = near expiry, blue = good
      const inkOf = ({ lot }) => (lot.days_left < 0 ? 'red' : lot.days_left <= 90 ? 'black' : 'blue')
      for (const ink of ['blue', 'black', 'red']) {
        const list = pallets.filter((pallet) => inkOf(pallet) === ink)
        if (list.length > 0) add(loadShape, shapes[ink], list).pallets = list
      }
      if (pallets.length > 0) add(palletShape, plasticBlue, pallets)

      const lines = placeLines(pallets)
      if (lines.length > 0) {
        const group = new THREE.InstancedMesh(lineShape, lineBlack, lines.length)
        place.rotation.y = 0
        lines.forEach(([x, z, wide, long, high], i) => {
          place.position.set(x, high / 2, z)
          place.scale.set(wide, high, long)
          place.updateMatrix()
          group.setMatrixAt(i, place.matrix)
        })
        world.add(group)
        loads.push(group)
      }

      renderer.shadowMap.needsUpdate = true
      showChosen()
      if (isFirst || (isNew && !walking)) goOutside()
      if (walking && !isFree(camera.position.x, camera.position.z)) goInside() // the new wall or pallet is on us
    },
    choose(index, lot) {
      chosen = index
      lotId = lot
      showChosen()
    },
    near(index) {
      if (!sections[index]) return // pressed before the first picture
      if (walking) goBeside(sections[index])
      else if (sections[index].cartons > 0) goNear(sections[index])
    },
    goInside,
    goOutside() {
      walking = false
      canvas.style.touchAction = 'pan-y'
      goOutside()
    },
    // The finger looks around, when we are inside
    lookBy(x, y) {
      look.turn += x * 0.004
      look.tilt = Math.min(1.2, Math.max(-1.2, look.tilt + y * 0.004))
      again()
    },
    hold(news) {
      steps = { ...steps, ...news }
      last = performance.now()
      again()
    },
    zoom(way) {
      if (walking) {
        const free = camera.position.clone().add(new THREE.Vector3(-Math.sin(look.turn), 0, -Math.cos(look.turn)).multiplyScalar(way * 1.5))
        goTo = { x: free.x, z: free.z }
        last = performance.now()
        again()
      } else fly(controls.target.clone().add(camera.position.clone().sub(controls.target).multiplyScalar(way > 0 ? 0.7 : 1.4)), controls.target.clone())
    },
    // What is under the finger? The first pallet on the line from the eye, or the floor
    find(event) {
      const area = canvas.getBoundingClientRect()
      const line = new THREE.Raycaster()
      line.setFromCamera(new THREE.Vector2(((event.clientX - area.left) / area.width) * 2 - 1, 1 - ((event.clientY - area.top) / area.height) * 2), camera)
      const point = new THREE.Vector3()
      let best = null
      for (const pallet of pallets) {
        if (!line.ray.intersectBox(pallet.area, point)) continue
        const far = point.distanceTo(camera.position)
        if (!best || far < best.far) best = { far, index: pallet.index, lot: pallet.lot.id }
      }
      if (best) return best
      if (!line.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0)), point)) return null
      const [x, y] = [point.x + room.width / 2, room.length / 2 - point.z]
      const index = sections.findIndex((item) => x > item.x && x < item.x + item.width && y > item.y && y < item.y + item.length)
      if (index >= 0) return { index }
      if (walking) {
        goTo = { x: point.x, z: point.z } // an empty floor: we walk there
        last = performance.now()
        again()
      }
      return null
    },
    resize() {
      const { clientWidth: wide, clientHeight: high } = canvas
      if (!wide) return
      camera.aspect = wide / high
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
      renderer.setSize(wide, high, false)
      cancelAnimationFrame(frame)
      draw(performance.now()) // now and not in the next frame: the new size empties the picture
    },
    stop() {
      cancelAnimationFrame(frame)
      controls.dispose()
      clean(world)
      renderer.dispose()
    },
  }
}

// ---------- 5. The component ----------

// We walk while we keep the button pressed
function WalkButton({ icon, label, onHold }) {
  return (
    <button type="button" aria-label={label} onPointerDown={() => onHold(true)}
      onPointerUp={() => onHold(false)} onPointerLeave={() => onHold(false)}
      onContextMenu={(event) => event.preventDefault()}>
      <IconCom name={icon} />
    </button>
  )
}

// room = { width: 12, length: 20, height: 5, door: 4.8 }: door = from the left wall to the door
// sections = [{ id, code, x, y, width, length, cartons, lots: [{ id, product, cartons, kg, days_left }] }, ...]
// chosen = the place of the chosen section in the list. mark = the id of the chosen lot, its cartons are blue
// lit = we came from the search, so we go close to this section. onChoose(place of the section, id of the lot or undefined)
function RoomView({ room, sections, chosen, mark, lit, onChoose }) {
  const [walking, setWalking] = useState(false)
  const [big, setBig] = useState(false) // on the whole screen
  const [lost, setLost] = useState(0) // +1 = the phone took the memory of the 3D, so we start again
  const [broken, setBroken] = useState(false) // no WebGL in this browser
  const canvas = useRef(null)
  const scene = useRef(null)
  const names = useRef([]) // the names over the sections
  const me = useRef(null) // our arrow on the small map
  const near = useRef(null) // the words under the map: the section next to us
  const finger = useRef(null)
  const { width, length, height, door } = room
  const section = sections[chosen]
  const lot = section?.lots?.find((item) => item.id === mark)

  useEffect(() => {
    const element = canvas.current
    const point = new THREE.Vector3()
    // After each picture: the names go over their sections, and our arrow moves on the map
    const handleView = ({ camera, walking: inside, turn, x, y, beside }) => {
      for (const name of names.current) {
        if (!name) continue
        point.set(...name.dataset.at.split(',').map(Number))
        if (inside) point.y = Math.min(point.y, 2.3) // inside, the names stand in front of our eyes
        point.project(camera)
        name.style.visibility = point.z < 1 ? 'visible' : 'hidden' // behind us
        name.style.transform = `translate(${(point.x + 1) * element.clientWidth / 2}px, ${(1 - point.y) * element.clientHeight / 2}px) translate(-50%, -50%)`
        name.style.zIndex = String(Math.round((1 - point.z) * 100000))
      }
      if (near.current) near.current.textContent = beside ? 'Next to ' + beside.code : 'In the aisle'
      me.current?.setAttribute('transform', `translate(${x} ${me.current.dataset.length - y}) rotate(${(turn * 180) / Math.PI})`)
    }
    try {
      scene.current = startScene(element, handleView)
    } catch {
      setTimeout(() => setBroken(true))
      return
    }
    const handleLost = () => {
      setWalking(false) // the new one starts outside
      setLost((count) => count + 1)
    }
    element.addEventListener('webglcontextlost', handleLost)
    const watcher = new ResizeObserver(() => scene.current.resize())
    watcher.observe(element)
    scene.current.resize()
    return () => {
      element.removeEventListener('webglcontextlost', handleLost)
      watcher.disconnect()
      scene.current.stop()
      scene.current = null
    }
  }, [lost])

  // While we pull a section on the plan the numbers change all the time, so we wait a moment
  useEffect(() => {
    const load = () => scene.current?.load({ width, length, height, door }, sections)
    const wait = setTimeout(load, scene.current?.isLoaded ? 120 : 0)
    if (scene.current) scene.current.isLoaded = true
    return () => clearTimeout(wait)
  }, [width, length, height, door, sections, lost])

  useEffect(() => {
    const wait = setTimeout(() => scene.current?.choose(chosen, mark), 0) // after the room is loaded
    return () => clearTimeout(wait)
  }, [chosen, mark, sections, lost])

  useEffect(() => {
    if (!lit) return
    const wait = setTimeout(() => scene.current?.near(chosen), 1300)
    return () => clearTimeout(wait)
  }, [lit]) // eslint-disable-line react-hooks/exhaustive-deps

  // Inside, the wheel walks and the page must not scroll. onWheel of React can't stop the page
  useEffect(() => {
    if (!walking) return
    const box = canvas.current.parentElement // also over the names and the small map
    const handleWheel = (event) => {
      event.preventDefault()
      scene.current.zoom(event.deltaY < 0 ? 1 : -1)
    }
    box.addEventListener('wheel', handleWheel, { passive: false })
    return () => box.removeEventListener('wheel', handleWheel)
  }, [walking])

  const choose = (index, newLot) => {
    onChoose(index, newLot)
    scene.current?.near(index)
    if (walking) canvas.current.focus({ preventScroll: true }) // a name goes away when it is behind us, the arrow keys must stay
  }

  const handleWalk = () => {
    if (walking) scene.current.goOutside()
    else scene.current.goInside()
    setWalking(!walking)
  }

  // A press that didn't move is a click. Inside, moving the finger looks around
  const handleDown = (event) => {
    finger.current = { x: event.clientX, y: event.clientY, moved: false }
    if (walking) canvas.current.setPointerCapture(event.pointerId)
  }

  const handleMove = (event) => {
    const old = finger.current
    if (!old) return
    const [x, y] = [event.clientX - old.x, event.clientY - old.y]
    if (!old.moved && Math.hypot(x, y) < 6) return
    if (walking) scene.current.lookBy(x, y)
    finger.current = walking ? { x: event.clientX, y: event.clientY, moved: true } : { ...old, moved: true }
  }

  const handleUp = (event) => {
    const isClick = finger.current && !finger.current.moved
    finger.current = null
    if (!isClick) return
    const found = scene.current.find(event)
    if (found) onChoose(found.index, found.lot)
    if (found && !walking) scene.current.near(found.index)
  }

  // For the whole box and not only the picture: after Go inside, the button still has the keyboard
  const handleKey = (event, way) => {
    if (event.key === 'Escape') setBig(false)
    const keys = { ArrowUp: { front: way }, ArrowDown: { front: -way }, ArrowLeft: { side: -way }, ArrowRight: { side: way } }
    if (!walking || !keys[event.key]) return
    event.preventDefault() // the page must not scroll
    scene.current.hold(keys[event.key])
  }

  // We went to another window or field with the key still down, so we never hear that it went up
  const handleBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) scene.current?.hold({ front: 0, side: 0 })
  }

  if (broken) return <p className="message warning">This browser can't show the 3D room. Everything about it is under this line.</p>

  const plan = section && layOut(section, height)

  return (
    <div className={'room3d' + (big ? ' big' : '') + (walking ? ' walking' : '')}
      onKeyDown={(event) => handleKey(event, 1)} onKeyUp={(event) => handleKey(event, 0)} onBlur={handleBlur}>
      <canvas key={lost} ref={canvas} tabIndex="0" role="img"
        aria-label="The room in 3D. Drag to turn it, press a section to see what is inside."
        onPointerDown={handleDown} onPointerMove={handleMove} onPointerUp={handleUp} onPointerCancel={() => { finger.current = null }} />

      {!walking && (
        <span className="room3d-sign" ref={(name) => { names.current[0] = name }}
          data-at={[door + DOOR / 2 - width / 2, 0, length / 2 + 1.6]}>Entrance</span>
      )}
      {sections.map((item, index) => (
        <button key={item.id ?? 'new ' + index} type="button" ref={(name) => { names.current[index + 1] = name }}
          data-at={[item.x + item.width / 2 - width / 2, item.cartons > 0 ? tallOf(item, height) + 0.3 : 0.1, length / 2 - item.y - item.length / 2]}
          className={'room3d-name' + (item.cartons > 0 ? ' full' : '') + (index === chosen && lit ? ' lit' : '')}
          aria-pressed={index === chosen} onClick={() => choose(index)}>
          {item.code}
          {item.cartons > 0 && index === chosen && <small> {item.cartons.toLocaleString('en')}</small>}
        </button>
      ))}

      {/* the small map: where we are, and where we look. Press a section and we go there */}
      {walking && (
        <div className="room3d-map" onMouseDown={(event) => event.preventDefault()}> {/* a press here must not take the arrow keys */}
          <svg viewBox={`-0.5 -0.5 ${width + 1} ${length + 1}`} aria-label="Where you are">
            <rect className="map-floor" width={width} height={length} />
            <rect className="map-door" x={door} y={length - 0.3} width={DOOR} height="0.6" />
            {sections.map((item, index) => (
              <g key={item.id ?? 'new ' + index} className={index === chosen ? 'chosen' : ''} onClick={() => choose(index)}>
                <rect x={item.x} y={length - item.y - item.length} width={item.width} height={item.length} />
                <text x={item.x + item.width / 2} y={length - item.y - item.length / 2}
                  fontSize={Math.min(item.width * 0.6, item.length * 0.7, Math.max(width, length) / 9)}>{item.code.slice(0, 3)}</text>
              </g>
            ))}
            <g ref={me} data-length={length}>
              <path className="map-me" transform={`scale(${Math.max(width, length) / 20})`} d="M0 -1.1L0.75 0.8L0 0.35L-0.75 0.8Z" />
            </g>
          </svg>
          <p ref={near} aria-live="polite" />
        </div>
      )}

      <div className="room3d-buttons">
        <button type="button" className="room3d-main" onClick={handleWalk}>
          <IconCom name={walking ? 'outside' : 'walk'} /> {walking ? 'Go outside' : 'Go inside'}
        </button>
        {walking && <WalkButton icon="up" label="Walk forward" onHold={(isHeld) => scene.current.hold({ front: isHeld ? 1 : 0 })} />}
        {walking && <WalkButton icon="down" label="Walk back" onHold={(isHeld) => scene.current.hold({ front: isHeld ? -1 : 0 })} />}
        {!walking && (
          <>
            <button type="button" aria-label="Closer" onClick={() => scene.current.zoom(1)}><IconCom name="plus" /></button>
            <button type="button" aria-label="Farther" onClick={() => scene.current.zoom(-1)}><IconCom name="minus" /></button>
            <button type="button" className="room3d-whole" aria-label="The whole room" onClick={() => scene.current.goOutside()}><IconCom name="rooms3d" /></button>
          </>
        )}
        <button type="button" aria-label={big ? 'Small again' : 'Whole screen'} onClick={() => setBig(!big)}>
          <IconCom name={big ? 'close' : 'grow'} />
        </button>
      </div>

      {section && (
        <p className="room3d-line" aria-live="polite">
          <b>Section {section.code}</b> {lot && `${lot.product}, ${lot.cartons.toLocaleString('en')} cartons`}
          <small>{section.width} × {section.length} m, fits about {plan.fits} pallets of 1 ton</small>
        </p>
      )}
    </div>
  )
}

export default RoomView

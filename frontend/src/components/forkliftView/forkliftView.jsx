import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import IconCom from '../iconCom/iconCom'
import './forkliftView.css'

// A forklift in 3D, like a new machine in a showroom, with three.js.
// 1. The tools that make a shape   2. makeShapes: all the parts, makeForklift: their colors   3. The floor and the lamps
// 4. startScene: the camera and the movements   5. ForkliftView: the component
// Everything is in meters. x goes to the front of the machine, y goes up, z goes to its right side.

const colors = { blue: 0x2b6cd4, light: 0x9fc3f7, white: 0xffffff, black: 0x14171c }
const MIDDLE = 0.35 // it turns around this point: the middle between the back and the end of the pallet
const FRONT = 0.345 // how big a front wheel is, from its middle to the floor
const BACK = 0.28
const VIEW = Math.tan((12 * Math.PI) / 180) // the camera sees 24 degrees, half of it up and half of it down
const SLOW = 0.22 // how fast it turns by itself
const LOOK = 0.9 // the camera looks at this height
const EDGES = [[-1.9, 0], [-1.9, 1.1], [-1.2, 2.25], [0.75, 2.15], [1.9, 0], [1.9, 1]] // the machine from the side, all of it must be in the picture
const isCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const { clamp, degToRad, lerp, smoothstep } = THREE.MathUtils

// ---------- 1. The tools ----------

// clone() builds the whole shape again, and this one only copies its points
const copy = (shape) => new THREE.BufferGeometry().copy(shape)

// A box with round edges. Many boxes have the same size, so each size is built one time
const boxes = {}
function box(long, high, wide, x, y, z, soft = 0.012) {
  const size = [long, high, wide, soft].join()
  boxes[size] ??= new RoundedBoxGeometry(long, high, wide, 1, soft)
  return copy(boxes[size]).translate(x, y, z)
}

// A round bar from one point to another
function bar(thick, from, to) {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
  const way = b.clone().sub(a)
  return new THREE.CapsuleGeometry(thick, way.length(), 3, 12)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()))
    .translate(...a.add(b).divideScalar(2))
}

// A pipe that bends through some points
const pipe = (thick, ...points) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point))), 32, thick, 16)

// A round thing around the line z, like a wheel. Each point is [far from the middle, place on z]
const turned = (points) => new THREE.LatheGeometry(points.map((point) => new THREE.Vector2(...point)), 48).rotateX(Math.PI / 2)

// The points of a round line, for the body over a wheel. 0 = the front of the wheel, 90 = its top
const arch = (x, y, far, from, to) => Array.from({ length: 13 }, (_, i) => {
  const angle = degToRad(lerp(from, to, i / 12))
  return [x + Math.cos(angle) * far, y + Math.sin(angle) * far, 0]
})

// A plate that we draw from the side, with soft edges. points = [x, y, how round this corner is]
function plate(wide, soft, points) {
  const shape = new THREE.Shape()
  const corners = points.map(([x, y]) => new THREE.Vector2(x, y))
  corners.forEach((corner, i) => {
    const bend = points[i][2] ?? soft * 1.5 // with less than this the soft edge has no place
    const [start, end] = [corners.at(i - 1), corners[(i + 1) % corners.length]].map((next) => next.clone().sub(corner).setLength(bend).add(corner))
    if (i === 0) shape.moveTo(...start)
    else shape.lineTo(...start)
    if (bend) shape.quadraticCurveTo(...corner, ...end)
  })
  const edges = { bevelThickness: soft, bevelSize: soft, bevelOffset: -soft, bevelSegments: 2 }
  const solid = new THREE.ExtrudeGeometry(shape, { depth: wide - soft * 2, curveSegments: 5, ...edges }).translate(0, 0, soft - wide / 2)
  solid.deleteAttribute('uv')
  solid.deleteAttribute('normal')
  // The light goes softly over the edges, and the two big sides stay flat
  const smooth = mergeVertices(solid)
  smooth.computeVertexNormals()
  const { position, normal } = smooth.attributes
  for (let i = 0; i < position.count; i++) {
    const side = position.getZ(i)
    if (Math.abs(side) > wide / 2 - 0.0005) normal.setXYZ(i, 0, 0, Math.sign(side))
  }
  return smooth
}

// The same thing on the left and on the right
const both = (z, shape) => [copy(shape).translate(0, 0, -z), shape.translate(0, 0, z)]

// ---------- 2. The machine ----------

// All the parts. Each group is { the name of a look: its shapes }. Diesel and gas have the same parts, only the last ones are different
function makeShapes() {
  const [body, rails, load, wheel, diesel, gas] = Array.from({ length: 6 }, () => ({}))
  const put = (group, look, ...shapes) => (group[look] ??= []).push(...shapes.flat())

  // The frame between the wheels, and the floor for the feet
  put(body, 'dark', box(1.66, 0.36, 0.76, 0.06, 0.42, 0), box(0.62, 0.36, 0.56, -0.99, 0.42, 0), box(0.62, 0.03, 0.84, 0.29, 0.63, 0))
  for (let i = 0; i < 7; i++) put(body, 'rubber', box(0.014, 0.012, 0.6, 0.06 + i * 0.075, 0.646, 0, 0.004))

  // The two sides, with a step between the wheels, and the dark inside over each wheel
  put(body, 'paint', both(0.49, plate(0.19, 0.02, [
    [-0.735, 0.67], [-0.13, 0.67, 0.07], [-0.06, 0.43, 0.07], [0.105, 0.43, 0.04], ...arch(0.6, FRONT, 0.5, 168, 60), [0.94, 0.7, 0.04],
    ...arch(0.6, FRONT, 0.415, 38, 194), ...arch(-0.98, BACK, 0.345, -6, 44.7),
  ])))
  put(body, 'dark', both(0.49, box(0.79, 0.07, 0.2, -0.22, 0.262, 0, 0.02)))
  put(body, 'rubber', both(0.49, box(0.15, 0.014, 0.14, 0.02, 0.434, 0, 0.005)),
    both(0.485, plate(0.15, 0.002, [...arch(0.6, FRONT, 0.417, 30, 196), ...arch(0.6, FRONT, 0.405, 196, 30)])),
    both(0.485, plate(0.15, 0.002, [...arch(-0.98, BACK, 0.347, -10, 186), ...arch(-0.98, BACK, 0.335, 186, -10)])))

  // The engine under the seat, and the front with the steering wheel
  put(body, 'paint',
    plate(1, 0.035, [[-0.735, 0.6], [-0.735, 1.045], [-0.13, 1.01, 0.09], [-0.03, 0.6]]),
    plate(0.86, 0.04, [[0.74, 0.6], [0.72, 0.85, 0.08], [0.6, 1, 0.05], [0.6, 1.13, 0.06], [0.72, 1.17, 0.06], [0.85, 1.05, 0.06], [0.86, 0.6]]))
  for (let i = 0; i < 5; i++) put(body, 'dark', both(0.5, box(0.24, 0.013, 0.012, -0.46, 0.78 + i * 0.034, 0, 0.004)))

  // The counterweight: heavy, and a little thinner at the back
  const weight = plate(1.17, 0.06, [[-0.75, 1.055], [-1.36, 1.1, 0.19], [-1.56, 0.74, 0.19], [-1.5, 0.28, 0.08], ...arch(-0.98, BACK, 0.345, 180, 68), [-0.749, 0.536, 0]])
  const { position } = weight.attributes
  for (let i = 0; i < position.count; i++) position.setZ(i, position.getZ(i) * (1 - 0.13 * clamp((-0.75 - position.getX(i)) / 0.78, 0, 1)))
  put(body, 'heavy', weight)
  put(body, 'dark', box(0.05, 0.19, 0.54, -1.518, 0.72, 0, 0.014), box(0.06, 0.1, 0.12, -1.505, 0.47, 0, 0.02), box(0.18, 0.1, 1, -1.43, 0.25, 0, 0.03))
  for (let i = 0; i < 4; i++) put(body, 'heavy', box(0.03, 0.014, 0.48, -1.53, 0.66 + i * 0.04, 0, 0.005))
  put(body, 'steel', bar(0.014, [-1.53, 0.42, 0], [-1.53, 0.52, 0]))

  // The roof. Its 4 posts are one bent piece on each side
  put(body, 'dark', both(0.47, plate(0.055, 0.016, [
    [0.84, 0.74], [0.55, 2.11, 0.14], [-0.74, 2.11, 0.14], [-0.8, 0.98], [-0.72, 0.98], [-0.665, 2.045, 0.09], [0.5, 2.045, 0.09], [0.765, 0.74],
  ])), box(0.07, 0.06, 0.92, 0.5, 2.078, 0), box(0.07, 0.06, 0.92, -0.688, 2.078, 0))
  for (let i = 1; i < 9; i++) put(body, 'dark', box(0.026, 0.045, 0.92, 0.5 - i * 0.132, 2.078, 0, 0.01))

  // The lights, 2 in front and 2 at the back
  const atBack = (shape) => shape.rotateZ(-0.4).translate(-1.475, 0.935, 0)
  put(body, 'dark', both(0.5, box(0.06, 0.1, 0.15, 0.7, 1.74, 0, 0.02)), both(0.34, atBack(box(0.03, 0.075, 0.19, 0, 0, 0, 0.014))))
  put(body, 'lamp', both(0.5, box(0.02, 0.07, 0.12, 0.723, 1.74, 0, 0.009)), both(0.34, atBack(box(0.03, 0.04, 0.155, -0.004, 0, 0, 0.01))))

  // The seat
  put(body, 'seat', box(0.4, 0.08, 0.4, -0.38, 1.045, 0),
    plate(0.5, 0.03, [[-0.6, 1.06, 0.04], [-0.6, 1.15, 0.04], [-0.2, 1.185, 0.05], [-0.09, 1.145, 0.045], [-0.13, 1.05, 0.04]]),
    plate(0.42, 0.035, [[-0.62, 1.1, 0.05], [-0.75, 1.64, 0.055], [-0.64, 1.67, 0.055], [-0.49, 1.13, 0.05]]),
    both(0.225, plate(0.085, 0.032, [[-0.61, 1.14, 0.05], [-0.72, 1.57, 0.055], [-0.59, 1.58, 0.055], [-0.45, 1.17, 0.055]])))

  // The steering wheel and the 3 handles
  const steering = [new THREE.TorusGeometry(0.165, 0.016, 12, 48).rotateX(Math.PI / 2), bar(0.03, [0, -0.02, 0], [0, 0.012, 0]), bar(0.018, [-0.12, 0.02, -0.115], [-0.12, 0.05, -0.115])]
  for (const angle of [0.5, 2.6, 4.7]) steering.push(bar(0.01, [0, 0, 0], [Math.cos(angle) * 0.16, 0, Math.sin(angle) * 0.16]))
  put(body, 'rubber', bar(0.028, [0.7, 0.98, 0], [0.42, 1.27, 0]), steering.map((shape) => shape.rotateZ(0.76).translate(0.4, 1.29, 0)))
  for (const z of [0.24, 0.3, 0.36]) {
    put(body, 'steel', bar(0.007, [0.66, 1.12, z], [0.59, 1.26, z]))
    put(body, 'rubber', bar(0.017, [0.59, 1.26, z], [0.586, 1.27, z]))
  }

  // The mast: 2 rails that stand, 2 rails that go up in them with the chains, and the pistons
  put(body, 'dark', both(0.43, box(0.15, 2, 0.024, 1.02, 1.1, 0, 0.01)), both(0.4, box(0.028, 2, 0.08, 0.957, 1.1, 0, 0.01)), both(0.4, box(0.028, 2, 0.08, 1.083, 1.1, 0, 0.01)),
    both(0.3, bar(0.042, [0.92, 0.25, 0], [0.92, 1.2, 0])), both(0.3, bar(0.034, [0.7, 0.5, 0], [0.94, 0.66, 0])),
    box(0.05, 0.11, 0.84, 0.95, 2.05, 0), box(0.05, 0.1, 0.84, 0.95, 1.16, 0), box(0.06, 0.12, 0.84, 0.97, 0.22, 0))
  put(rails, 'dark', both(0.352, box(0.12, 1.9, 0.02, 1.03, 1.09, 0, 0.006)), both(0.33, box(0.022, 1.9, 0.06, 1.085, 1.09, 0, 0.006)), box(0.07, 0.09, 0.7, 1.035, 1.99, 0))
  put(rails, 'steel', both(0.3, bar(0.022, [0.92, 0.9, 0], [0.92, 1.94, 0])))
  put(rails, 'fork', both(0.19, turned([[0, -0.018], [0.046, -0.018], [0.04, 0], [0.046, 0.018], [0, 0.018]]).translate(1.062, 1.9, 0)))
  for (let i = 0; i < 37; i++) put(rails, 'fork', both(0.19, new THREE.BoxGeometry(0.012, 0.034, i % 2 ? 0.032 : 0.02).translate(1.108, 0.46 + i * 0.039, 0)))

  // The carriage with its back, and the 2 forks
  put(load, 'dark', box(0.05, 0.11, 1, 1.13, 0.22, 0), box(0.05, 0.11, 1, 1.13, 0.58, 0), both(0.234, box(0.05, 0.47, 0.06, 1.1, 0.4, 0)), bar(0.016, [1.13, 1.2, -0.48], [1.13, 1.2, 0.48]))
  for (let i = -3; i <= 3; i++) put(load, 'dark', bar(Math.abs(i) === 3 ? 0.016 : 0.011, [1.13, 0.6, i * 0.16], [1.13, 1.2, i * 0.16]))
  put(load, 'fork', both(0.26, plate(0.125, 0.01, [[1.158, 0.68], [1.2, 0.68], [1.2, 0.085, 0.03], [2.24, 0.064, 0], [2.25, 0.05, 0], [1.158, 0.04, 0.06]])))

  // The pallet: 7 boards, 3 boards across, 9 blocks and 3 boards under them
  const wood = (long, high, wide, x, y, z) => put(load, 'pallet', box(long, high, wide, 1.715 + x, y - 0.021, z, 0.006))
  for (let i = -3; i <= 3; i++) wood(0.11, 0.022, 1.2, i * 0.148, 0.139, 0)
  for (const z of [-0.53, 0, 0.53]) {
    wood(1, 0.022, 0.13, 0, 0.117, z)
    wood(1, 0.022, 0.13, 0, 0.011, z)
    for (const x of [-0.43, 0, 0.43]) wood(0.13, 0.084, 0.13, x, 0.064, z)
  }
  // The cartons: 4, and 3 on them
  for (let i = 0; i < 7; i++) {
    const carton = box(0.485, 0.3, 0.585, 1.715 + (i & 1 ? -0.247 : 0.247), i > 3 ? 0.585 : 0.281, i & 2 ? -0.297 : 0.297)
    const { uv, normal } = carton.attributes
    for (let p = 0; p < uv.count; p++) uv.setX(p, uv.getX(p) / 2 + (Math.abs(normal.getY(p)) > 0.6 ? 0.5 : 0)) // the side or the top of the picture
    put(load, 'carton', carton)
  }

  // A wheel: the rubber with its blocks, and the rim with its holes and bolts
  put(wheel, 'rubber', turned([[0.2, -0.075], [0.24, -0.088], [0.295, -0.09], [0.325, -0.076], [0.332, -0.05], [0.332, 0.05], [0.325, 0.076], [0.295, 0.09], [0.24, 0.088], [0.2, 0.075]]))
  for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1
    put(wheel, 'rubber', new THREE.BoxGeometry(0.03, 0.034, 0.088).translate(0, 0.328, 0).rotateY(side * 0.35).translate(0, 0, side * 0.045).rotateZ((i * Math.PI) / 20))
  }
  put(wheel, 'rim', turned([[0.215, -0.07], [0.212, 0.07], [0.207, 0.08], [0.196, 0.08], [0.188, 0.068], [0.178, 0.01], [0.168, -0.004], [0.112, 0.012], [0.098, 0.022], [0.074, 0.024], [0.066, 0.034], [0.06, 0.066], [0.05, 0.072], [0, 0.074]]))
  for (let i = 0; i < 8; i++) {
    put(wheel, 'steel', bar(0.009, [0, 0.085, 0.02], [0, 0.085, 0.034]).rotateZ((i * Math.PI) / 4))
    put(wheel, 'rubber', new THREE.CircleGeometry(0.017, 20).translate(0, 0.14, 0.008).rotateZ(((i + 0.5) * Math.PI) / 4))
  }

  // Only diesel has an exhaust pipe
  put(diesel, 'steel', pipe(0.034, [-0.9, 1, -0.4], [-0.9, 1.5, -0.4], [-0.9, 2.05, -0.4], [-0.92, 2.2, -0.4], [-1.01, 2.3, -0.4]))
  put(diesel, 'dark', bar(0.027, [-0.985, 2.279, -0.4], [-0.986, 2.28, -0.4]), bar(0.055, [-0.9, 1.24, -0.4], [-0.9, 1.84, -0.4]), box(0.14, 0.03, 0.14, -0.9, 1.085, -0.4))
  for (let i = 0; i < 6; i++) put(diesel, 'steel', new THREE.TorusGeometry(0.055, 0.004, 8, 32).rotateX(Math.PI / 2).translate(-0.9, 1.29 + i * 0.1, -0.4))

  // Only gas has a cylinder, lying behind the seat
  put(gas, 'heavy', turned([[0, -0.44], [0.08, -0.434], [0.14, -0.4], [0.165, -0.33], [0.165, 0.33], [0.14, 0.4], [0.08, 0.434], [0, 0.44]]).translate(-1.12, 1.28, 0))
  put(gas, 'steel', turned([[0.1, 0.4], [0.108, 0.49], [0.098, 0.49], [0.09, 0.4]]).translate(-1.12, 1.28, 0), bar(0.02, [-1.12, 1.28, 0.42], [-1.12, 1.28, 0.5]))
  put(gas, 'dark', box(0.28, 0.05, 0.66, -1.12, 1.1, 0), both(0.2, box(0.3, 0.12, 0.05, -1.12, 1.14, 0)),
    both(0.2, turned([[0.16, -0.026], [0.174, -0.022], [0.174, 0.022], [0.16, 0.026]]).translate(-1.12, 1.28, 0)))
  put(gas, 'rubber', pipe(0.012, [-1.12, 1.28, 0.5], [-1.06, 1.22, 0.55], [-0.94, 1.12, 0.5], [-0.84, 1.02, 0.42]))

  // All the shapes with the same look become one
  const join = (group) => Object.entries(group).map(([look, shapes]) => [look, mergeGeometries(shapes.map((shape) => {
    if (look !== 'carton') shape.deleteAttribute('uv')
    return shape.index ? shape.toNonIndexed() : shape
  }))])
  return Object.fromEntries(Object.entries({ body, rails, load, wheel, diesel, gas }).map(([name, group]) => [name, join(group)]))
}

// A carton of fish: its side on the left half of the picture, its top on the right half
function paintCarton() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const pen = canvas.getContext('2d')
  pen.fillStyle = '#f4f7fc'
  pen.fillRect(0, 0, 512, 256)
  pen.fillStyle = '#2b6cd4'
  pen.fillRect(0, 196, 256, 30)
  pen.beginPath() // a small fish
  pen.ellipse(72, 96, 40, 22, 0, 0, 7)
  pen.moveTo(104, 96)
  pen.lineTo(134, 74)
  pen.lineTo(134, 118)
  pen.fill()
  pen.globalAlpha = 0.55 // the label
  for (const [y, wide] of [[66, 70], [86, 70], [106, 44]]) pen.fillRect(160, y, wide, 8)
  pen.globalAlpha = 1
  pen.fillStyle = '#9fc3f7' // the tape
  pen.fillRect(256, 110, 256, 36)
  pen.fillRect(118, 0, 20, 38)
  const picture = new THREE.CanvasTexture(canvas)
  picture.colorSpace = THREE.SRGBColorSpace
  picture.anisotropy = 8
  return picture
}

// One machine with its colors. Diesel is blue, gas is white and light blue
function makeForklift(shapes, fuel) {
  const isGas = fuel === 'gas'
  const shiny = (color, more) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 1, clearcoatRoughness: 0.07, transparent: true, ...more })
  const plain = (color, roughness, more) => new THREE.MeshStandardMaterial({ color, roughness, transparent: true, ...more })
  const looks = {
    paint: shiny(isGas ? colors.white : colors.blue),
    heavy: shiny(isGas ? colors.light : colors.blue),
    rim: shiny(isGas ? colors.light : colors.white),
    dark: shiny(colors.black, { roughness: 0.4, ior: 1.7, clearcoatRoughness: 0.15 }),
    seat: shiny(colors.black, { roughness: 0.6, clearcoat: 0.35, clearcoatRoughness: 0.45 }),
    rubber: plain(colors.black, 0.68),
    steel: plain(0xdfe5ee, 0.22, { metalness: 1 }),
    fork: plain(0x59616d, 0.38, { metalness: 0.9 }),
    lamp: plain(colors.light, 0.5, { emissive: 0xc4dcff, emissiveIntensity: 0.9 }),
    pallet: plain(isGas ? colors.blue : colors.white, 0.55),
    carton: plain(colors.white, 0.7, { map: paintCarton() }),
  }
  const build = (list) => {
    const part = new THREE.Group()
    for (const [look, shape] of list) {
      const mesh = new THREE.Mesh(shape, looks[look])
      mesh.castShadow = mesh.receiveShadow = true
      part.add(mesh)
    }
    return part
  }
  const group = new THREE.Group()
  const [body, rails, load] = [[...shapes.body, ...shapes[fuel]], shapes.rails, shapes.load].map(build)
  group.add(body, rails, load)
  const wheels = [[0.6, FRONT, 0.487], [-0.98, BACK, 0.46]].flatMap(([x, size, z]) => [-1, 1].map((side) => {
    const holder = new THREE.Group() // the wheels of the left side look to the left
    holder.position.set(x, size, side * z)
    holder.rotation.y = side > 0 ? 0 : Math.PI
    holder.scale.setScalar(size / FRONT)
    holder.add(build(shapes.wheel))
    group.add(holder)
    return { rotation: holder.children[0].rotation, way: -side / size }
  }))
  return { group, rails, load, wheels, looks: Object.values(looks) }
}

// ---------- 3. The floor and the lamps ----------

// A soft mirror: strong under the machine, then it fades. way = where the machine looks
const mirrorShader = {
  name: 'SoftMirror',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, way: { value: new THREE.Vector2() }, strong: { value: 0 } },
  vertexShader: `
    uniform mat4 textureMatrix;
    varying vec4 place;
    varying vec3 spot;
    void main() {
      place = textureMatrix * vec4(position, 1.0);
      spot = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 way;
    uniform float strong;
    varying vec4 place;
    varying vec3 spot;
    void main() {
      vec2 on = vec2(spot.x * way.x - spot.z * way.y, spot.x * way.y + spot.z * way.x);
      float far = length(max(abs(on) - vec2(1.5, 0.3), 0.0));
      if (far > 1.3) discard;
      vec4 sum = vec4(0.0);
      for (int i = 0; i < 16; i++) { // 16 points around this one: farther from the machine = softer
        float turn = float(i) * 2.4;
        vec2 step = vec2(cos(turn), sin(turn)) * sqrt(float(i)) * 0.0022 * far;
        sum += texture2D(tDiffuse, place.xy / place.w + step) / 16.0;
      }
      gl_FragColor = vec4(sum.rgb / max(sum.a, 0.001), sum.a * strong * (1.0 - smoothstep(0.1, 1.3, far)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}

// The dark under the machine, where the light does not come. We draw boxes outside of the picture, and only their soft shadows are in it
function paintShade() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const pen = canvas.getContext('2d')
  pen.scale(200, 200) // 1 meter = 200 pixels
  pen.shadowColor = '#12305f'
  pen.shadowOffsetX = 2000
  const shade = (x, z, long, wide, soft, dark) => {
    pen.globalAlpha = dark
    pen.shadowBlur = soft * 200
    pen.fillRect(x - MIDDLE - long / 2 + 2.56 - 10, z - wide / 2 + 1.28, long, wide)
  }
  shade(-0.2, 0, 2.4, 0.9, 0.34, 0.75)
  shade(1.72, 0, 0.95, 1.15, 0.3, 0.5)
  for (const [x, long] of [[0.6, 0.3], [-0.98, 0.24]]) for (const z of [-0.48, 0.48]) shade(x, z, long, 0.17, 0.09, 0.9)
  return new THREE.CanvasTexture(canvas)
}

// The lamps of the studio. We don't see them, but the paint shines because of them
function makeStudio() {
  const studio = new THREE.Scene()
  studio.background = new THREE.Color(0.24, 0.27, 0.32)
  for (const [light, wide, high, x, y, z] of [
    [7, 4.5, 2, 0, 5, 0], [5, 1, 5, -5, 2.4, 2.2], [3, 0.8, 5, 5, 2.2, 2.6], [3, 6, 0.9, 0, 2.6, -5], [1.1, 14, 14, 0, -3, 0],
  ]) {
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshBasicMaterial({ color: new THREE.Color(light, light, light), side: THREE.DoubleSide }))
    lamp.position.set(x, y, z)
    lamp.lookAt(0, 0, 0)
    studio.add(lamp)
  }
  return studio
}

// ---------- 4. The scene ----------

function startScene() {
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.VSMShadowMap
  const world = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 60)
  world.environment = new THREE.PMREMGenerator(renderer).fromScene(makeStudio(), 0.01).texture
  world.environmentIntensity = 0.75
  world.add(new THREE.HemisphereLight(0xffffff, 0xc3d7f7, 0.55))
  const lamp = new THREE.DirectionalLight(0xffffff, 1.9)
  lamp.position.set(-3, 8, 4)
  lamp.castShadow = true
  lamp.shadow.radius = 5
  lamp.shadow.blurSamples = 10
  lamp.shadow.bias = -0.0005
  lamp.shadow.normalBias = 0.02
  Object.assign(lamp.shadow.camera, { left: -2.2, right: 2.2, top: 2.5, bottom: -1.9, near: 3, far: 14 })
  world.add(lamp)

  const flat = (shape, material, order) => {
    const thing = new THREE.Mesh(shape, material)
    thing.rotation.x = -Math.PI / 2
    thing.renderOrder = order // under the machine
    return thing
  }
  const shadows = flat(new THREE.PlaneGeometry(9, 9), new THREE.ShadowMaterial({ color: 0x1c3f7a, depthWrite: false }), -2)
  shadows.receiveShadow = true
  const dark = flat(new THREE.PlaneGeometry(5.12, 2.56), new THREE.MeshBasicMaterial({ map: paintShade(), transparent: true, depthWrite: false }), -1)
  const mirror = new Reflector(new THREE.PlaneGeometry(9, 9), { shader: mirrorShader, multisample: 0 })
  mirror.rotation.x = -Math.PI / 2
  mirror.renderOrder = -3
  Object.assign(mirror.material, { transparent: true, depthWrite: false })
  const stage = new THREE.Group() // what turns
  world.add(shadows, mirror, stage)

  // While a machine fades, this one goes first and writes only how far it is. So we don't see the engine through the body
  const ghost = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  const shapes = makeShapes()
  const machines = {}
  const addMachine = (fuel) => {
    const machine = makeForklift(shapes, fuel)
    const meshes = []
    machine.group.traverse((thing) => thing.isMesh && meshes.push(thing))
    for (const mesh of meshes) {
      const copy = new THREE.Mesh(mesh.geometry, ghost)
      copy.renderOrder = -0.5
      mesh.add(copy)
    }
    stage.add(machine.group)
    return machine
  }

  let goal = '' // the type we want to see
  let shown = '' // the type on the floor
  let there = 0 // 1 = it stands on its place, 0 = it's away
  let turn = 0
  let tilt = 0 // the mouse goes up or down: we look from higher or from lower
  let speed = SLOW
  let slow = SLOW // to the side where the finger pushed it
  let touched = 0 // when the finger moved the last time
  let lifted = 0 // when the forks began to go up
  let away = 0 // from the camera to the machine
  let isHeld = false
  let isSeen = false
  let frame = 0
  let last = 0

  const again = () => {
    if (goal && !frame && isSeen && !document.hidden) frame = requestAnimationFrame(draw)
  }

  function draw(time) {
    frame = 0
    if (!canvas.clientWidth) return
    const calm = isCalm()
    const seconds = clamp((time - last) / 1000, 0, 0.05)
    last = time

    // One machine drives back and fades, then the other one drives in
    if (shown !== goal) {
      there = calm ? 0 : Math.max(0, there - seconds / 0.45)
      if (there === 0) {
        if (shown) machines[shown].group.visible = false
        shown = goal
        machines[shown] ??= addMachine(shown)
        machines[shown].group.visible = true
        machines[shown].group.add(dark)
        turn = Math.PI + 0.72 // it looks to the words, and a little to us
        away = 0
      }
    }
    if (shown === goal) there = calm ? 1 : Math.min(1, there + seconds)
    const { group, looks, wheels, rails, load } = machines[shown]

    // After the finger it goes on a little, then it turns slowly again
    if (!isHeld) {
      speed = calm ? 0 : slow + (speed - slow) * Math.exp(-2.6 * seconds)
      turn += speed * seconds
      if (!calm) tilt *= Math.exp(-1.2 * seconds)
    }
    const drive = (1 - there) ** 3 * -1.5
    const up = calm || !lifted ? 0 : clamp((time - lifted) / 2400, 0, 1)
    const high = smoothstep(up, 0, 0.45) - smoothstep(up, 0.52, 1)
    stage.rotation.y = turn
    group.position.x = drive - MIDDLE
    for (const wheel of wheels) wheel.rotation.z = drive * wheel.way
    load.position.y = 0.12 + high * 0.34
    rails.position.y = high * 0.17
    for (const look of looks) Object.assign(look, { opacity: smoothstep(there, 0, 0.7), transparent: there < 1 }) // solid is faster to draw
    ghost.visible = there < 1
    dark.position.set(MIDDLE, 0.002, 0)
    dark.material.opacity = there * 0.62
    shadows.material.opacity = there * 0.2

    // How far must the camera be to see all of it? From the side the machine is long, so the camera goes back a little
    const [c, s] = [Math.cos(turn), Math.sin(turn)]
    const [flat, steep] = [Math.cos(0.25 + tilt), Math.sin(0.25 + tilt)]
    const wide = VIEW * camera.aspect * 0.94
    let need = 1.5 / wide
    for (const [x, y] of EDGES) for (const z of [-0.6, 0.6]) {
      const [right, front] = [x * c + z * s, z * c - x * s]
      const [top, near] = [(y - LOOK) * flat - front * steep, (y - LOOK) * steep + front * flat]
      need = Math.max(need, Math.abs(right) / wide + near, Math.abs(top) / (VIEW * 0.92) + near)
    }
    away = away && !calm ? lerp(away, need, 1 - Math.exp(-4 * seconds)) : need
    camera.position.set(0, LOOK + away * steep, away * flat)
    camera.lookAt(0, LOOK, 0)
    mirror.material.uniforms.way.value.set(c, s)
    mirror.material.uniforms.strong.value = there * 0.42
    renderer.render(world, camera)
    if (!calm) again()
  }

  const resize = () => {
    const { clientWidth: wide, clientHeight: tall } = canvas
    if (!wide || !goal) return
    camera.aspect = wide / tall
    camera.updateProjectionMatrix()
    const ratio = Math.min(2, window.devicePixelRatio)
    renderer.setPixelRatio(ratio)
    renderer.setSize(wide, tall, false)
    mirror.getRenderTarget().setSize((wide * ratio) / 2, (tall * ratio) / 2)
    cancelAnimationFrame(frame)
    draw(performance.now()) // now and not in the next frame: the new size empties the picture
  }

  // Out of the screen, or in a hidden tab, we draw nothing: the phone stays cool
  const wake = () => {
    last = performance.now()
    again()
  }
  const size = new ResizeObserver(resize)
  size.observe(canvas)
  const screen = new IntersectionObserver(([entry]) => {
    isSeen = entry.isIntersecting
    wake()
  })
  screen.observe(canvas)
  document.addEventListener('visibilitychange', wake)

  return {
    canvas,
    wake,
    show(fuel) {
      goal = fuel
      if (shown) wake()
      else resize()
    },
    // The forks go up a little and come down, one time
    lift() {
      lifted = performance.now()
      again()
    },
    // The finger is on the machine, or it left
    hold(isOn) {
      if (isOn || performance.now() - touched > 80) speed = 0 // it stood still before it left
      else slow = Math.sign(speed) * SLOW || slow
      isHeld = isOn
      wake()
    },
    turnBy(x, y) {
      const seconds = Math.max(0.008, (performance.now() - touched) / 1000)
      touched = performance.now()
      turn += x * 0.01
      tilt = clamp(tilt + y * 0.005, -0.2, 0.6)
      speed = clamp(lerp(speed, (x * 0.01) / seconds, 0.4), -5, 5)
      again()
    },
    stop() {
      cancelAnimationFrame(frame)
      size.disconnect()
      screen.disconnect()
      document.removeEventListener('visibilitychange', wake)
      world.traverse((thing) => {
        thing.geometry?.dispose()
        thing.material?.map?.dispose()
        thing.material?.dispose()
      })
      mirror.dispose()
      lamp.shadow.dispose()
      world.environment.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}

// ---------- 5. The component ----------

// There is only one scene. From one page of the forklifts to another it moves with us, and it does not start again
let scene = null

// fuel = diesel or gas, or nothing while we don't know it yet. lifts = +1 each time the forks must go up and down
function ForkliftView({ fuel, lifts }) {
  const [lost, setLost] = useState(0) // +1 = the phone took the memory of the 3D, so we start again
  const [isOff, setIsOff] = useState(false) // no WebGL in this browser
  const place = useRef(null)
  const finger = useRef(null) // where the finger is

  useLayoutEffect(() => {
    try {
      scene ??= startScene()
    } catch {
      setTimeout(() => setIsOff(true))
      return
    }
    const { canvas } = scene
    const from = canvas.parentElement
    if (from && from !== place.current) canvas.className = 'moved'
    place.current.replaceChildren(canvas)
    scene.wake()
    const handleLost = () => {
      scene.stop()
      scene = null
      setLost((count) => count + 1)
    }
    canvas.addEventListener('webglcontextlost', handleLost)
    return () => {
      canvas.removeEventListener('webglcontextlost', handleLost)
      setTimeout(() => {
        if (canvas.isConnected || scene?.canvas !== canvas) return // the next page took it
        scene.stop()
        scene = null
      })
    }
  }, [lost])

  useEffect(() => {
    if (fuel) scene?.show(fuel)
  }, [fuel, lost])

  useEffect(() => {
    if (lifts) scene?.lift()
  }, [lifts])

  const handleDown = (event) => {
    finger.current = { x: event.clientX, y: event.clientY }
    place.current.setPointerCapture(event.pointerId)
    scene?.hold(true)
  }

  const handleMove = (event) => {
    if (!finger.current) return
    scene?.turnBy(event.clientX - finger.current.x, event.clientY - finger.current.y)
    finger.current = { x: event.clientX, y: event.clientY }
  }

  const handleUp = () => {
    finger.current = null
    scene?.hold(false)
  }

  if (isOff) return <IconCom name="forklift" />

  return (
    <div className="forklift-view" ref={place} role="img" aria-label="The forklift in 3D"
      onPointerDown={handleDown} onPointerMove={handleMove} onPointerUp={handleUp} onPointerCancel={handleUp} />
  )
}

export default ForkliftView

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import './palletView.css'

// The 3 types of pallets in 3D, side by side in a white studio, with three.js.
// 1. makePallet: a pallet from its real parts   2. The floor: a soft mirror and a soft shade
// 3. startScene: the camera, the light and the movements   4. PalletView: the component
// Everything is in meters. x goes right, y goes up, and z comes to us. 0, 0, 0 is the middle of the floor.

const looks = {
  vessel: { width: 1.2, length: 1, tall: 0.15, color: 0x2b6cd4, edge: 0x2b6cd4 },
  supply: { width: 1.2, length: 1, tall: 0.15, color: 0x14171c, edge: 0x14171c },
  room: { width: 1.45, length: 1.2, tall: 0.18, color: 0xffffff, edge: 0x9fc3f7 }, // the big one
}
const HIGHEST = 8 // pallets in the highest stack
const VIEW = Math.tan((12 * Math.PI) / 180) // the camera sees 24 degrees, half of it up and half of it down
const isCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const { clamp, lerp, smoothstep } = THREE.MathUtils

// ---------- 1. One pallet ----------

// 7 boards on top with gaps, 3 boards across under them, 9 blocks, and 3 boards on the floor.
// half = -1 or 1: only its left or its right piece, for a pallet that breaks
function makePallet({ width, length, tall, color, edge }, half = 0) {
  const board = tall * 0.16
  const parts = []
  const add = (wide, high, deep, x, y, z, side) => {
    const part = new RoundedBoxGeometry(wide, high, deep, 1, 0.01).translate(x, y, z) // 0.01 = the soft edges
    const { normal } = part.attributes
    const [top, around] = [new THREE.Color(color), new THREE.Color(side)]
    const paint = Array.from({ length: normal.count }, (_, i) => (Math.abs(normal.getY(i)) > 0.6 ? top : around).toArray()).flat()
    parts.push(part.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3)))
  }
  // a board from the left to the right. Each one breaks at another place, so the crack is not straight
  const addLong = (deep, y, z) => {
    const crack = Math.sin(z * 40) * 0.08
    const from = half > 0 ? crack : -width / 2
    const to = half < 0 ? crack : width / 2
    add(to - from, board, deep, (from + to) / 2, y, z, edge)
  }
  for (let i = -3; i <= 3; i++) addLong(length * 0.11, tall - board / 2, (i / 3) * length * 0.445)
  for (const x of [-1, 0, 1]) {
    if (half * x < 0 || (half > 0 && x === 0)) continue // the blocks of the other piece
    add(width * 0.12, board, length, x * width * 0.44, tall - board * 1.5, 0, edge)
    for (const z of [-1, 0, 1]) add(width * 0.12, tall - board * 3, length * 0.13, x * width * 0.44, tall / 2 - board / 2, z * length * 0.435, color)
  }
  for (const z of [-1, 0, 1]) addLong(length * 0.13, board / 2, z * length * 0.435)
  return mergeGeometries(parts)
}

// ---------- 2. The floor ----------

// A soft mirror: strong next to a stack, then it fades. feet = where the 3 stacks stand
const mirrorShader = {
  name: 'SoftMirror',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, feet: { value: [] } },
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
    uniform vec3 feet[3];
    varying vec4 place;
    varying vec3 spot;
    void main() {
      float far = 9.0;
      for (int i = 0; i < 3; i++) far = min(far, distance(spot, feet[i]));
      if (far > 1.45) discard;
      vec4 sum = vec4(0.0);
      for (int i = 0; i < 16; i++) { // 16 points around this one: farther from the stack = softer
        float turn = float(i) * 2.4;
        vec2 step = vec2(cos(turn), sin(turn)) * sqrt(float(i)) * 0.002 * far;
        sum += texture2D(tDiffuse, place.xy / place.w + step) / 16.0;
      }
      gl_FragColor = vec4(sum.rgb / max(sum.a, 0.001), sum.a * 0.34 * (1.0 - smoothstep(0.5, 1.45, far)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}

// The dark under a stack, where the light does not come. We draw a box outside of the picture, and only its soft shadow is in it
function paintShade() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const pen = canvas.getContext('2d')
  pen.shadowColor = '#12305f'
  pen.shadowBlur = 44
  pen.shadowOffsetX = 256
  pen.fillRect(-206, 50, 156, 156)
  return new THREE.CanvasTexture(canvas)
}

// With 0 pallets there is only this thin line on the floor
function makeOutline({ width, length }) {
  const box = (wide, deep) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector2(x * wide, y * deep))
  const shape = new THREE.Shape(box(width / 2, length / 2))
  shape.holes.push(new THREE.Path(box(width / 2 - 0.014, length / 2 - 0.03)))
  return new THREE.ShapeGeometry(shape)
}

// ---------- 3. The scene ----------

function startScene(canvas, onMove) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.VSMShadowMap
  const world = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60)
  world.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  world.environmentIntensity = 0.42
  world.add(new THREE.HemisphereLight(0xffffff, 0xc3d7f7, 0.5))
  const lamp = new THREE.DirectionalLight(0xffffff, 1.8)
  lamp.position.set(-3, 8, 4)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(1024, 1024)
  lamp.shadow.radius = 9
  lamp.shadow.blurSamples = 12
  lamp.shadow.bias = -0.0005
  Object.assign(lamp.shadow.camera, { left: -6.1, right: 6.1, top: 5.1, bottom: -5.1, near: 1, far: 18 })
  world.add(lamp)

  const flat = (shape, material, order) => {
    const thing = new THREE.Mesh(shape, material)
    thing.rotation.x = -Math.PI / 2
    thing.renderOrder = order // under the pallets
    return thing
  }
  const shadows = flat(new THREE.PlaneGeometry(9.2, 7.6), new THREE.ShadowMaterial({ color: 0x1c3f7a, opacity: 0.16, depthWrite: false }), -2)
  shadows.receiveShadow = true
  const mirror = new Reflector(new THREE.PlaneGeometry(40, 40), { shader: mirrorShader })
  mirror.rotation.x = -Math.PI / 2
  mirror.renderOrder = -3
  Object.assign(mirror.material, { transparent: true, depthWrite: false })
  world.add(shadows, mirror)

  const shade = paintShade()
  const stacks = Object.entries(looks).map(([id, look], index) => {
    const group = new THREE.Group()
    const hand = new THREE.Mesh(new THREE.BoxGeometry(look.width, 1, look.length)) // what we press: a box around the stack
    hand.visible = false
    const dark = flat(new THREE.PlaneGeometry(look.width * 1.64, look.length * 1.64), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }), -1)
    const line = flat(makeOutline(look), new THREE.MeshBasicMaterial({ color: look.edge, transparent: true, depthWrite: false }), -1)
    group.add(hand, dark, line)
    world.add(group)
    return {
      id, look, group, hand, dark, line,
      shape: makePallet(look), halves: [makePallet(look, -1), makePallet(look, 1)],
      pallets: [], have: 0, x: index - 1, near: 0, turn: 0, hidden: 0, // near: 1 = it came forward, -1 = it went back. hidden = its name
    }
  })
  mirror.material.uniforms.feet.value = stacks.map((stack) => stack.group.position)

  let chosen = ''
  let moves = [] // everything that moves now: step(t) gets 0 at the start, and 1 at the end
  let isSeen = false
  let gap = 2.3 // between two stacks
  let away = 9 // from the camera to the stacks
  let turn = 0 // how much the finger turned the scene
  let speed = 0 // it turns a little more after the finger leaves
  let touched = 0 // when the finger moved the last time
  let isHeld = false
  let frame = 0
  let last = 0

  const again = () => {
    if (!frame && isSeen) frame = requestAnimationFrame(draw)
  }

  const move = (thing, wait, time, step, after) => {
    moves = moves.filter((item) => item.thing !== thing) // the new movement takes the place of the old one
    moves.push({ thing, start: performance.now() + wait, time, step, after })
    again()
  }

  const addPallet = (stack, shape, level) => {
    const pallet = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, transparent: true }))
    pallet.position.y = level * stack.look.tall
    pallet.castShadow = true
    pallet.receiveShadow = true
    stack.group.add(pallet)
    return pallet
  }

  const remove = (pallet) => {
    pallet.removeFromParent()
    pallet.material.dispose()
  }

  const setPallet = (pallet, y, opacity) => {
    pallet.position.y = y
    pallet.material.opacity = opacity
    pallet.visible = opacity > 0
  }

  // A pallet comes down on its place
  const dropIn = (pallet, wait, after) => {
    const { y } = pallet.position
    move(pallet, wait, 800, (t) => setPallet(pallet, y + (1 - t) ** 3 * 0.8, Math.min(1, t * 2.5)), after)
  }

  // A pallet goes up and disappears
  const liftOut = (pallet, wait) => {
    const { y } = pallet.position
    move(pallet, wait, 700, (t) => setPallet(pallet, y + t * t * 0.8, 1 - smoothstep(t, 0.35, 1)), () => remove(pallet))
  }

  // The pallet cracks in the middle, then its two pieces go away
  const crack = (stack, level) => {
    const y = level * stack.look.tall
    const pieces = stack.halves.map((half) => addPallet(stack, half, level))
    move(pieces, 0, 1700, (t) => {
      const open = 1 - (1 - Math.min(1, t / 0.3)) ** 3
      const gone = smoothstep(t, 0.4, 1)
      pieces.forEach((piece, index) => {
        const side = index ? 1 : -1
        const angle = open * 0.2 + gone * 0.35
        setPallet(piece, y + (stack.look.width / 2) * Math.sin(angle) + gone * 0.3, 1 - gone)
        piece.position.x = side * gone * 0.25
        piece.rotation.z = -side * angle
        piece.material.userData.red = open
      })
    }, () => pieces.forEach(remove))
  }

  function draw(time) {
    frame = 0
    if (!canvas.clientWidth) return
    const calm = isCalm()
    const seconds = Math.min(0.05, (time - last) / 1000)
    last = time

    moves = moves.filter(({ start, time: long, step, after }) => {
      const t = calm ? 1 : clamp((time - start) / long, 0, 1)
      step(t)
      if (t === 1) after?.()
      return t < 1
    })
    // The pallets turn with the finger, all around, and the camera goes only a little to the side:
    // so the stacks are always next to each other, and no name goes out of the picture
    if (!isHeld) {
      turn += speed * seconds
      speed = calm || Math.abs(speed) < 0.02 ? 0 : speed * Math.exp(-4 * seconds)
    }
    const side = Math.sin(turn) * 0.3
    const middle = 0.15 - 0.25 * Math.max(0, ...stacks.map((stack) => stack.near)) // room for the name of the one in front
    camera.position.setFromSphericalCoords(away, 1.21, -side).add({ x: 0, y: middle, z: 0 })
    camera.lookAt(0, middle, 0)
    camera.updateMatrixWorld()
    const pixels = (point) => [((point.project(camera).x + 1) / 2) * canvas.clientWidth, ((1 - point.y) / 2) * canvas.clientHeight]

    const names = {}
    for (const stack of stacks) {
      const near = Math.max(0, stack.near)
      const back = Math.max(0, -stack.near)
      if (stack.id === chosen && !calm && !isHeld) stack.turn += seconds * 0.35 * near
      stack.group.position.set(stack.x * gap, 0, (near * 0.15 - back * 0.14) * away)
      stack.group.rotation.y = 0.5 + stack.turn + turn - side // 0.5 = we see a corner, not only the front
      stack.hand.scale.y = Math.max(0.3, stack.pallets.length * stack.look.tall)
      stack.hand.position.y = stack.hand.scale.y / 2
      let ground = 0 // 1 = a pallet lies on the floor
      for (const { material, position } of stack.group.children) {
        if (!material.emissive) continue // only the pallets
        ground = Math.max(ground, material.opacity * (1 - position.y / 0.4))
        material.color.setScalar(1 - back * 0.72)
        material.emissive.set(0xd3e5fd).multiplyScalar(back * 0.72)
        if (material.userData.red) material.emissive.set(0x96181b).multiplyScalar(material.userData.red * 0.6)
      }
      stack.dark.material.opacity = ground * 0.5 * (1 - back * 0.6)
      stack.line.material.opacity = (1 - ground) * (1 - back * 0.6)
      // Its name stands in front of it on the floor
      const { position } = stack.group
      const [x] = pixels(position.clone())
      const [, y] = pixels(camera.position.clone().setY(0).setLength(1.1).add(position))
      names[stack.id] = { x, y, opacity: (1 - back * 0.5) * (1 - stack.hidden) }
    }
    renderer.render(world, camera)
    onMove(names)
    if (speed || moves.length > 0 || (chosen && !calm)) again()
  }

  return {
    // The numbers changed. broken = the type that lost a pallet just now
    load(types, broken) {
      const most = Math.max(...types.map((type) => type.have))
      stacks.forEach((stack, index) => {
        const { have } = types.find((type) => type.id === stack.id)
        const high = have && Math.max(1, Math.round((have / most) * Math.min(HIGHEST, most)))
        const { pallets } = stack
        const old = pallets.length
        const isBroken = stack.id === broken && old > 0
        if (isBroken) {
          if (high < old) remove(pallets.pop())
          crack(stack, old - 1)
        }
        for (let wait = index * 120; pallets.length > high; wait += 130) liftOut(pallets.pop(), wait)
        for (let wait = index * 120; pallets.length < high; wait += 130) {
          const pallet = addPallet(stack, stack.shape, pallets.length)
          pallets.push(pallet)
          dropIn(pallet, wait)
        }
        // Another number, but the stack stays as high as before: one pallet still comes or goes
        if (!isBroken && high === old && have !== stack.have) {
          const extra = addPallet(stack, stack.shape, high - 1)
          if (have > stack.have) dropIn(extra, 0, () => remove(extra))
          else liftOut(extra, 0)
        }
        stack.have = have
      })
      again()
    },
    // The chosen one comes forward to the middle, and the two others go back to the sides. '' = all in one line
    choose(id) {
      chosen = id
      const others = stacks.filter((stack) => stack.id !== id)
      stacks.forEach((stack, index) => {
        const { x, near, turn } = stack
        const goal = !id ? [index - 1, 0] : stack.id === id ? [0, 1] : [stack === others[0] ? -1.25 : 1.25, -1]
        const front = Math.round(turn / Math.PI) * Math.PI // a pallet looks the same after half a turn
        move(stack, 0, 1200, (t) => {
          stack.near = lerp(near, goal[1], smoothstep(t, 0, 0.75)) // first forward, then to the side: they don't touch each other
          stack.x = lerp(x, goal[0], smoothstep(t, 0.15, 1))
          if (goal[1] < 1) stack.turn = lerp(turn, front, smoothstep(t, 0, 1))
          // it goes behind another stack: its name is away until it's there
          if (Math.min(near, goal[1]) < 0 && Math.abs(goal[0] - x) > 0.5) stack.hidden = Math.min(1, Math.sin(t * Math.PI) * 3)
        })
      })
    },
    // Which stack is under the finger?
    find(event) {
      const area = canvas.getBoundingClientRect()
      const line = new THREE.Raycaster()
      line.setFromCamera(new THREE.Vector2(((event.clientX - area.left) / area.width) * 2 - 1, 1 - ((event.clientY - area.top) / area.height) * 2), camera)
      const [hit] = line.intersectObjects(stacks.map((stack) => stack.hand))
      return stacks.find((stack) => stack.hand === hit?.object)?.id
    },
    // The finger is on the scene, or it left
    hold(isOn) {
      if (isOn || performance.now() - touched > 80) speed = 0 // it stood still before it left
      isHeld = isOn
      again()
    },
    turnBy(x) {
      const seconds = Math.max(0.008, (performance.now() - touched) / 1000)
      touched = performance.now()
      turn += x * 0.01
      speed = clamp(lerp(speed, (x * 0.01) / seconds, 0.4), -4, 4)
      again()
    },
    // Out of the screen we draw nothing
    show(isOn) {
      isSeen = isOn
      last = performance.now()
      again()
    },
    resize() {
      const { clientWidth: wide, clientHeight: high } = canvas
      if (!wide) return
      camera.aspect = wide / high
      camera.updateProjectionMatrix()
      const isPhone = camera.aspect < 1.3
      gap = isPhone ? 1.65 : 2.3
      away = Math.max(9.4, (gap + (isPhone ? 1.05 : 1.3)) / (VIEW * camera.aspect)) // the 3 stacks fill the width
      const ratio = Math.min(2, window.devicePixelRatio)
      renderer.setPixelRatio(ratio)
      renderer.setSize(wide, high, false)
      mirror.getRenderTarget().setSize((wide * ratio) / 2, (high * ratio) / 2)
      cancelAnimationFrame(frame)
      draw(performance.now()) // now and not in the next frame: the new size empties the picture
    },
    stop() {
      cancelAnimationFrame(frame)
      world.traverse((thing) => {
        thing.geometry?.dispose()
        thing.material?.dispose()
      })
      stacks.forEach(({ shape, halves }) => [shape, ...halves].forEach((item) => item.dispose()))
      shade.dispose()
      mirror.dispose()
      lamp.shadow.dispose()
      world.environment.dispose()
      renderer.dispose()
    },
  }
}

// ---------- 4. The component ----------

// types = [{ id: 'vessel', name: 'Vessel pallets', have: 60 }, ...]. chosen = the id of a type, or '' for all
// broken = the type that lost a pallet just now. cards = what we show when this browser has no 3D
function PalletView({ types, chosen, broken, cards, onChoose }) {
  const [lost, setLost] = useState(0) // +1 = the phone took the memory of the 3D, so we start again
  const [isOff, setIsOff] = useState(false) // no WebGL in this browser
  const canvas = useRef(null)
  const scene = useRef(null)
  const names = useRef({}) // the words under the stacks
  const finger = useRef(null) // where the finger is

  useEffect(() => {
    const element = canvas.current
    try {
      scene.current = startScene(element, (places) => {
        for (const [id, { x, y, opacity }] of Object.entries(places)) {
          const name = names.current[id] // empty when we leave the page
          if (name) Object.assign(name.style, { visibility: 'visible', opacity, transform: `translate(${x}px, ${y}px) translateX(-50%)` })
        }
      })
    } catch {
      setTimeout(() => setIsOff(true))
      return
    }
    const handleLost = () => setLost((count) => count + 1)
    element.addEventListener('webglcontextlost', handleLost)
    const size = new ResizeObserver(() => scene.current.resize())
    size.observe(element)
    const screen = new IntersectionObserver(([entry]) => scene.current.show(entry.intersectionRatio > 0.1), { threshold: [0, 0.1, 0.2] })
    screen.observe(element)
    scene.current.resize()
    return () => {
      element.removeEventListener('webglcontextlost', handleLost)
      size.disconnect()
      screen.disconnect()
      scene.current.stop()
      scene.current = null
    }
  }, [lost])

  useEffect(() => scene.current?.load(types, broken), [types, broken, lost])
  useEffect(() => scene.current?.choose(chosen), [chosen, lost])

  const handleDown = (event) => {
    finger.current = { x: event.clientX, y: event.clientY, moved: false }
    canvas.current.setPointerCapture(event.pointerId)
    scene.current.hold(true)
  }

  const handleMove = (event) => {
    const old = finger.current
    if (!old) canvas.current.style.cursor = scene.current.find(event) ? 'pointer' : '' // a mouse over a stack
    if (!old) return
    if (!old.moved && Math.hypot(event.clientX - old.x, event.clientY - old.y) < 6) return
    if (old.moved) scene.current.turnBy(event.clientX - old.x)
    finger.current = { x: event.clientX, y: event.clientY, moved: true }
  }

  // A press that did not move is a click
  const handleUp = (event) => {
    const isClick = event.type === 'pointerup' && finger.current && !finger.current.moved
    finger.current = null
    scene.current?.hold(false)
    const id = isClick && scene.current.find(event)
    if (id) onChoose(id)
  }

  if (isOff) return cards

  return (
    <div className="pallet-view" role="group" aria-label="The types of pallets">
      <canvas key={lost} ref={canvas} role="img" aria-label="The pallets in 3D"
        onPointerDown={handleDown} onPointerMove={handleMove} onPointerUp={handleUp} onPointerCancel={handleUp} />
      {types.map((item) => (
        <button key={item.id} type="button" ref={(name) => { names.current[item.id] = name }}
          aria-pressed={item.id === chosen} onClick={() => onChoose(item.id)}>
          {item.name}
          <b>{item.have.toLocaleString('en')}</b>
        </button>
      ))}
    </div>
  )
}

export default PalletView

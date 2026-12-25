import { useEffect, useRef, useState } from 'react'
import IconCom from '../iconCom/iconCom'
import './roomView.css'

const CELL = 90 // the length of one section, in pixels
const WIDTH = 296 // the two rows (108 + 108) and the aisle between them (80)
const sides = ['top', 'front', 'back', 'left', 'right']
const walls = ['back', 'left', 'right', 'door-left', 'door-right']

// The room in 3D, and we turn it with the mouse, the finger or the arrow keys.
// Row 1 is on the left when we walk in, and column 1 is next to the door.
// sections = [{ id: 1, code: 'A', row: 1, col: 1, cartons: 620 }, ...]
// chosen = the place of the chosen section in the list. lit = this section lights up, we came from the search
function RoomView({ sections, chosen, lit, onChoose }) {
  const [view, setView] = useState(null) // { turn, tilt } in degrees, null = the first view
  const [moving, setMoving] = useState(false)
  const [size, setSize] = useState({ width: 900, height: 500 }) // the blue box on the screen
  const box = useRef(null)
  const drag = useRef(null) // where the finger went down

  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setSize(entry.contentRect))
    watcher.observe(box.current)
    return () => watcher.disconnect()
  }, [])

  const first = { turn: size.width < 560 ? 16 : 52, tilt: 50 }
  const { turn, tilt } = view ?? first
  const length = (sections.length / 2) * CELL
  const most = Math.max(1, ...sections.map((section) => section.cartons)) // 1, so we never divide by 0

  // How big the room looks from this side, so it always fits in the blue box
  const sin = Math.abs(Math.sin((turn * Math.PI) / 180))
  const cos = Math.abs(Math.cos((turn * Math.PI) / 180))
  const long = length * 1.1 + 150 // with the light in front of the door
  const wide = long * sin + WIDTH * cos + 60
  const tall = (long * cos + WIDTH * sin) * Math.cos((tilt * Math.PI) / 180) + 130
  const zoom = Math.min((size.width * 0.9) / wide, (size.height * 0.98) / tall, 1.4)

  // the room turns with these numbers, and the words turn back with them
  const look = { '--turn': turn + 'deg', '--tilt': tilt + 'deg', '--zoom': zoom }

  // tilt stays between 22 (from above) and 60 (from the side), so we never see the room from below
  const turnTo = (newTurn, newTilt) => setView({ turn: newTurn, tilt: Math.min(60, Math.max(22, newTilt)) })

  const handleDown = (event) => {
    drag.current = { x: event.clientX, y: event.clientY, turn, tilt }
  }

  const handleMove = (event) => {
    if (!drag.current) return
    const x = event.clientX - drag.current.x
    const y = event.clientY - drag.current.y
    if (!moving && Math.hypot(x, y) < 6) return // a small move is still a click
    if (!moving) box.current.setPointerCapture(event.pointerId)
    setMoving(true)
    turnTo(drag.current.turn - x * 0.4, drag.current.tilt - y * 0.25)
  }

  const handleUp = () => {
    drag.current = null
    setMoving(false)
  }

  const handleKey = (event) => {
    const steps = { ArrowLeft: [15, 0], ArrowRight: [-15, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }
    const step = steps[event.key]
    if (!step) return
    event.preventDefault() // the page must not scroll
    turnTo(turn + step[0], tilt + step[1])
  }

  // The shortest way back, also after many turns
  const handleBack = () => turnTo(first.turn + Math.round((turn - first.turn) / 360) * 360, first.tilt)

  return (
    <div className="room3d">
      <div
        ref={box}
        className={'room3d-box' + (moving ? ' moving' : '') + (zoom < 0.75 ? ' far' : '')}
        role="group"
        aria-label="The room in 3D. The arrow keys turn it."
        tabIndex="0"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onKeyDown={handleKey}
      >
        <div className="room3d-room" style={{ ...look, '--length': length + 'px' }}>
          <span className="room3d-floor" />
          <span className="room3d-light" />

          {/* each wall has two faces: we see the inside when it is far, and only glass when it is near us */}
          {walls.map((wall) => <span key={wall} className={'wall ' + wall} />)}
          {walls.map((wall) => <span key={wall} className={'wall glass ' + wall} />)}
          <span className="room3d-door" />
          <span className="room3d-sign" style={look}>Entrance</span>

          {sections.map((section, index) => (
            <div
              key={section.row + '-' + section.col}
              className={'block' + (section.cartons > 0 ? ' full' : '') + (index === chosen ? ' chosen' : '') + (index === chosen && lit ? ' lit' : '')}
              style={{
                gridRow: sections.length / 2 + 1 - section.col,
                gridColumn: section.row * 2 - 1,
                // 1 to 4 cartons high, compared with the fullest section
                '--high': section.cartons > 0 ? Math.ceil((section.cartons / most) * 4) * 14 + 8 + 'px' : '0px',
                '--wait': section.col * 0.05 + 0.2 + 's',
              }}
              onClick={() => onChoose(index)}
            >
              {section.cartons > 0 && (
                <div className="cartons">{sides.map((side) => <i key={side} className={side} />)}</div>
              )}
              <button type="button" className="block-name" style={look} aria-pressed={index === chosen}>
                {section.code}
                {section.cartons > 0 && <small> {section.cartons.toLocaleString('en')}</small>}
              </button>
            </div>
          ))}
        </div>
      </div>

      <button type="button" className="room3d-back" onClick={handleBack}>
        <IconCom name="door" /> From the entrance
      </button>
    </div>
  )
}

export default RoomView

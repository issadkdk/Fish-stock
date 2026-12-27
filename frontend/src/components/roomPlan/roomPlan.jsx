import { useEffect, useRef, useState } from 'react'
import IconCom from '../iconCom/iconCom'
import './roomPlan.css'

const DOOR = 2.4 // the width of a door
const FREE = 1.5 // we leave this free in front of the door
const round = (value) => Math.round(value * 100) / 100
const between = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))
const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
const names = [...letters, ...letters.flatMap((one) => letters.map((two) => one + two))] // A, B ... Z, AA, AB ...

const nameOf = (section) => section.code.trim().toUpperCase() // a and A are the same name

// Do two rectangles touch each other? Side by side is fine
const isOn = (a, b) =>
  a.x < b.x + b.width - 0.001 && a.x + a.width > b.x + 0.001 && a.y < b.y + b.length - 0.001 && a.y + a.length > b.y + 0.001

// What is wrong with this section? PHP checks the same things again when we save
function problemOf(section, sections, room) {
  if (section.width < 1 || section.length < 1) return 'is too small. It is 1 m or more on each side'
  if (section.x < 0 || section.y < 0 || section.x + section.width > room.width + 0.001 || section.y + section.length > room.length + 0.001) {
    return 'goes out of the room'
  }
  if (isOn(section, { x: room.door, y: 0, width: DOOR, length: FREE })) return 'blocks the door'
  const other = sections.find((item) => item !== section && isOn(section, item))
  if (other) return 'is on section ' + other.code
  if (sections.some((item) => item !== section && nameOf(item) === nameOf(section))) return 'has the same name as another one'
}

// The room from above, in meters. The wall of the door is at the bottom, like on a paper plan.
// We move a section with the finger, and we pull its corner to change its size.
// room = { width: 12, length: 20, door: 4.8 }: door = from the left wall to the door
// sections = [{ id, code, x, y, width, length, cartons }]: x = from the left wall, y = from the wall of the door
// chosen = the place of the chosen section in the list. onlyNew = the saved sections can't move, only the new one
function RoomPlan({ room, sections, chosen, onlyNew, onChoose, onChange }) {
  const [full, setFull] = useState(null) // the sections and the room, when there was no free place left
  const svg = useRef(null)
  const drag = useRef(null) // what the finger holds, and where the section was
  const section = sections[chosen]
  const canMove = (item) => !onlyNew || !item.id
  const isFull = full?.sections === sections && full.room === room // we changed something = we can try again

  // The finger moves the section and not the page. touch-action in the CSS does not work on a part of a drawing
  useEffect(() => {
    const element = svg.current
    const handleTouch = (event) => event.target.closest('.plan-section:not(.fixed)') && event.preventDefault()
    element.addEventListener('touchstart', handleTouch, { passive: false }) // passive = we can't stop it
    return () => element.removeEventListener('touchstart', handleTouch)
  }, [])

  const change = (news, index = chosen) =>
    onChange(sections.map((item, place) => (place === index ? { ...item, ...news } : item)))

  // The place of the finger, in meters
  const pointOf = (event) => {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.current.getScreenCTM().inverse())
    return { x: point.x, y: room.length - point.y }
  }

  // It goes by 10 cm, and it sticks to a wall or to another section when it is near
  const stick = (value, lines) => {
    const near = lines.filter((line) => Math.abs(line - value) < 0.3).sort((a, b) => Math.abs(a - value) - Math.abs(b - value))
    return round(near[0] ?? Math.round(value * 10) / 10)
  }

  const handleDown = (event, index, isCorner) => {
    event.stopPropagation()
    if (!canMove(sections[index])) return // the finger may only scroll the page here, so we wait for the click
    onChoose(index)
    svg.current.setPointerCapture(event.pointerId)
    drag.current = { index, isCorner, from: pointOf(event), start: sections[index], down: event, moved: false }
  }

  const handleMove = (event) => {
    if (!drag.current) return
    const { index, isCorner, from, start, down, moved } = drag.current
    if (!moved && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < 6) return // only a press, a finger is never still
    drag.current.moved = true
    const now = pointOf(event)
    const others = sections.filter((_, place) => place !== index)
    const linesX = [0, room.width, ...others.flatMap((item) => [item.x, item.x + item.width])]
    const linesY = [0, room.length, ...others.flatMap((item) => [item.y, item.y + item.length])]

    if (isCorner) {
      const right = stick(start.x + start.width + now.x - from.x, linesX)
      const back = stick(start.y + start.length + now.y - from.y, linesY)
      change({ width: round(between(right - start.x, 1, room.width - start.x)), length: round(between(back - start.y, 1, room.length - start.y)) }, index)
      return
    }
    // Both sides can stick: the left one, or the right one
    const x = stick(start.x + now.x - from.x, [...linesX, ...linesX.map((line) => line - start.width)])
    const y = stick(start.y + now.y - from.y, [...linesY, ...linesY.map((line) => line - start.length)])
    change({ x: round(between(x, 0, room.width - start.width)), y: round(between(y, 0, room.length - start.length)) }, index)
  }

  const handleKey = (event, index) => {
    const steps = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }
    const step = steps[event.key]
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault() // Space scrolls the page
      onChoose(index)
    }
    if (!step || !canMove(sections[index])) return
    event.preventDefault() // the arrows too
    change({ x: round(sections[index].x + step[0]), y: round(sections[index].y + step[1]) }, index)
  }

  // A new section has the size of the chosen one, or it is smaller when there is no place for that.
  // It goes to the first free place, from the end wall to the door
  const handleAdd = () => {
    const code = names.find((name) => !sections.some((item) => nameOf(item) === name))
    for (const part of [1, 0.75, 0.5, 0.25]) {
      const width = round(between((section?.width ?? 3.6) * part, 1, room.width))
      const length = round(between((section?.length ?? 5) * part, 1, room.length))
      for (let y = room.length - length; y >= -0.001; y -= 0.25) {
        for (let x = 0; x <= room.width - width + 0.001; x += 0.25) {
          const added = { id: null, code, x: round(x), y: round(Math.max(0, y)), width, length, cartons: 0 }
          if (!problemOf(added, sections, room)) {
            onChange([...sections, added])
            onChoose(sections.length)
            return
          }
        }
      }
    }
    setFull({ sections, room })
  }

  const handleRemove = () => {
    onChange(sections.filter((_, index) => index !== chosen))
    if (!onlyNew) onChoose(Math.max(0, chosen - 1))
  }

  const problems = sections.map((item) => problemOf(item, sections, room))
  const wrong = problems.findIndex(Boolean)
  const isDoorOut = room.door < 0 || room.door + DOOR > room.width + 0.001
  const unit = Math.max(room.width, room.length) / 40 // the words and the lines keep the same size in a big room

  return (
    <div className="plan">
      <div className="plan-buttons">
        {!(onlyNew && sections.some((item) => !item.id)) && ( // in an import we add one, then we save it
          <button type="button" className="button blue" onClick={handleAdd}><IconCom name="plus" /> Add section</button>
        )}
        {section && canMove(section) && (
          <>
            <button type="button" className="button" onClick={() => change({ width: section.length, length: section.width })}>
              <IconCom name="turn" /> Turn
            </button>
            <button type="button" className="button" onClick={() => change({ x: round((room.width - section.width) / 2) })}>
              <IconCom name="middle" /> Middle
            </button>
            {!section.cartons && (
              <button type="button" className="button" onClick={handleRemove}><IconCom name="close" /> Remove</button>
            )}
          </>
        )}
      </div>

      <svg ref={svg} viewBox={`${-unit} ${-unit} ${room.width + unit * 2} ${room.length + unit * 4}`}
        role="group" aria-label="The plan of the room, from above"
        onPointerMove={handleMove} onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}>
        <defs>
          <pattern id="meter" width="1" height="1" patternUnits="userSpaceOnUse">
            <path d="M1 0H0V1" className="plan-meter" />
          </pattern>
        </defs>
        <rect className="plan-floor" width={room.width} height={room.length} strokeWidth={unit * 0.35} />
        <rect fill="url(#meter)" width={room.width} height={room.length} />
        <rect className="plan-free" x={room.door} y={room.length - FREE} width={DOOR} height={FREE} />
        <rect className="plan-door" x={room.door} y={room.length - unit * 0.2} width={DOOR} height={unit * 0.4} />
        <text className="plan-entrance" x={room.door + DOOR / 2} y={room.length + unit * 1.9} fontSize={unit * 1.4}>Entrance</text>

        {sections.map((item, index) => {
          const size = Math.min(unit * 2.2, item.width * 0.5, item.length * 0.6)
          return (
            <g key={item.id ?? 'new ' + index} role="button" tabIndex="0" aria-pressed={index === chosen}
              aria-label={`Section ${item.code}, ${item.width} by ${item.length} m`}
              className={'plan-section' + (index === chosen ? ' chosen' : '') + (item.cartons > 0 ? ' full' : '')
                + (problems[index] ? ' wrong' : '') + (canMove(item) ? '' : ' fixed')}
              transform={`translate(${item.x} ${room.length - item.y - item.length})`}
              onPointerDown={(event) => handleDown(event, index, false)} onClick={() => onChoose(index)}
              onKeyDown={(event) => handleKey(event, index)}>
              <rect width={item.width} height={item.length} rx={unit * 0.3} strokeWidth={unit * 0.15} />
              {/* a long name is squeezed, so it stays in its section. A letter is about half as wide as it is high */}
              <text x={item.width / 2} y={item.length / 2} fontSize={size} lengthAdjust="spacingAndGlyphs"
                textLength={item.code.length * size * 0.55 > item.width * 0.85 ? item.width * 0.85 : undefined}>{item.code}</text>
              {index === chosen && canMove(item) && (
                <circle cx={item.width} cy="0" r={unit * 0.9} strokeWidth={unit * 0.25}
                  onPointerDown={(event) => handleDown(event, index, true)} />
              )}
            </g>
          )
        })}
      </svg>

      {isFull && (
        <p className="message error" role="alert">There is no free place in this room. Make a section smaller, or make the room bigger.</p>
      )}
      {!isFull && (isDoorOut || wrong >= 0) && (
        <p className="message error" role="alert">
          {isDoorOut ? 'The door goes out of its wall. A door is 2.4 m wide.' : `Section ${sections[wrong].code} ${problems[wrong]}.`}
        </p>
      )}
    </div>
  )
}

export default RoomPlan

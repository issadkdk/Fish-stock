import { useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router'
import FishCom from '../fishCom/fishCom'
import IconCom from '../iconCom/iconCom'
import ProfileCom from '../profileCom/profileCom'
import './sidebarCom.css'

const links = [
  { to: '/home', icon: 'dashboard', text: 'Dashboard' },
  { to: '/search', icon: 'search', text: 'Search' },
  { to: '/rooms', icon: 'rooms', text: 'Rooms' }, // not a page: it opens the list of rooms
  { to: '/pallets', icon: 'pallets', text: 'Pallets' },
  { to: '/forklifts', icon: 'forklift', text: 'Forklifts' },
  { to: '/sale', icon: 'sale', text: 'New sale' },
  { to: '/customers', icon: 'customers', text: 'Customers' },
  { to: '/import', icon: 'import', text: 'New import' },
  { to: '/history', icon: 'history', text: 'History' },
]

function SidebarCom({ open, setOpen, company, user }) {
  const { pathname, key } = useLocation()
  const navigate = useNavigate()
  const [data, setData] = useState({ rooms: [], archived: [] })
  const [alerts, setAlerts] = useState([]) // the oil reminders of the forklifts
  const [showRooms, setShowRooms] = useState(pathname.startsWith('/rooms'))
  const [mouse, setMouse] = useState(null) // the place of the line under the mouse

  // key is new after each move in the app, so the list of rooms is always fresh
  useEffect(() => {
    fetch('/api/get_rooms.php')
      .then((response) => {
        if (response.status === 401) navigate('/') // the session ended
        return response.json()
      })
      .then((result) => result.ok && setData(result))
      .catch(() => {}) // the open section shows the connection error
  }, [key, navigate])

  // The oil reminders. The page of a forklift also says when they change, with the event "forklifts"
  useEffect(() => {
    const read = () => {
      fetch('/api/get_forklifts.php?alerts=1')
        .then((response) => response.json())
        .then((result) => result.ok && setAlerts(result.alerts))
        .catch(() => {}) // the menu works without them
    }
    read()
    window.addEventListener('forklifts', read)
    return () => window.removeEventListener('forklifts', read)
  }, [key])

  // The lines under Rooms
  const inside = [
    ...data.rooms.map((room) => ({ to: '/rooms/' + room.id, icon: 'door', text: room.name, inside: true })),
    { to: '/rooms/new', icon: 'plus', text: 'Add room', inside: true },
    { to: '/rooms/count', icon: 'count', text: 'Stock count', inside: true },
  ]
  if (data.archived.length > 0) {
    inside.push({ to: '/rooms/archived', icon: 'archive', text: 'Archived rooms', inside: true })
  }

  // All the lines, each one with its place: 0 = the first one.
  // When the list is closed, its lines wait in the same place as Rooms, and nobody sees them
  const listOpen = open && showRooms
  let place = -1
  const lines = links
    .flatMap((link) => (link.to === '/rooms' ? [link, ...inside] : [link]))
    .map((line) => ({ ...line, place: line.inside && !listOpen ? place : ++place }))
  // The open line. A tab belongs to its line: /sale/reserved keeps New sale marked
  const isOpen = (line) => line.to === pathname || (line.to !== '/rooms' && pathname.startsWith(line.to + '/'))
  const chosen = lines.find(isOpen)?.place ?? -1

  // When the menu is closed to icons, this opens the menu and the list together
  const handleRooms = () => {
    setShowRooms(!listOpen)
    setOpen(true)
  }

  // On a phone the menu closes after choosing, but first we see the blue shape arrive
  const handleChoose = () => {
    if (window.innerWidth <= 900) setTimeout(() => setOpen(false), 600)
  }

  return (
    <aside className={open ? 'sidebar open' : 'sidebar'}>
      <div className="sidebar-name">
        <FishCom />
        <strong className="sidebar-text">{company}</strong>
      </div>

      <button
        className="sidebar-toggle"
        onClick={() => setOpen(!open)}
        aria-label={open ? 'Close menu' : 'Open menu'}
        aria-expanded={open}
      >
        <IconCom name="arrow" />
      </button>

      <nav onMouseLeave={() => setMouse(null)}>
        {/* Two round shapes for all the lines (56px = one line):
            the pale one follows the mouse, the blue one slides to the open line */}
        <div className="sidebar-chosen pale" style={{ transform: `translateY(${(mouse ?? chosen) * 56}px)` }} />
        <div className="sidebar-chosen" style={{ transform: `translateY(${chosen * 56}px)` }} />

        {lines.map((line) => (line.to === '/rooms' ? (
          <button key={line.to} type="button" title={line.text} aria-expanded={listOpen}
            className={!listOpen && pathname.startsWith('/rooms') ? 'active' : ''}
            style={{ transform: `translateY(${line.place * 56}px)` }}
            onClick={handleRooms} onMouseEnter={() => setMouse(line.place)}>
            <IconCom name={line.icon} />
            <span className="sidebar-text">{line.text}</span>
            <span className="sidebar-text sidebar-more"><IconCom name="arrow" /></span>
          </button>
        ) : (
          <NavLink key={line.to} to={line.to} title={line.text}
            className={(line.inside ? 'inside' : '') + (line.inside && !listOpen ? ' folded' : '')}
            style={{ transform: `translateY(${line.place * 56}px)` }}
            onClick={handleChoose} onMouseEnter={() => setMouse(line.place)}>
            <IconCom name={line.icon} />
            <span className="sidebar-text">{line.text}</span>
            {line.to === '/forklifts' && alerts.length > 0 && (
              <b className={alerts.some((item) => item.oil_late) ? 'sidebar-count late' : 'sidebar-count'}
                role="img" aria-label={'Oil reminders: ' + alerts.length}>{alerts.length}</b>
            )}
          </NavLink>
        )))}
      </nav>

      {user && <ProfileCom user={user} />}
    </aside>
  )
}

export default SidebarCom

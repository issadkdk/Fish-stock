import { useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import FishCom from '../fishCom/fishCom'
import IconCom from '../iconCom/iconCom'
import ProfileCom from '../profileCom/profileCom'
import './sidebarCom.css'

const links = [
  { to: '/home', icon: 'dashboard', text: 'Dashboard' },
  { to: '/search', icon: 'search', text: 'Search' },
  { to: '/rooms', icon: 'rooms', text: 'Rooms' },
  { to: '/sale', icon: 'sale', text: 'New sale' },
  { to: '/import', icon: 'import', text: 'New import' },
  { to: '/history', icon: 'history', text: 'History' },
]

function SidebarCom({ open, setOpen, company, user }) {
  const { pathname } = useLocation()
  const place = links.findIndex((link) => link.to === pathname) // 0 = the first link
  const [mouse, setMouse] = useState(null) // the link under the mouse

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
        {/* Two round shapes for all the links (56px = one link):
            the pale one follows the mouse, the blue one slides to the open link */}
        <div className="sidebar-chosen pale" style={{ transform: `translateY(${(mouse ?? place) * 56}px)` }} />
        <div className="sidebar-chosen" style={{ transform: `translateY(${place * 56}px)` }} />

        {links.map((link, index) => (
          <NavLink key={link.to} to={link.to} title={link.text}
            onClick={handleChoose} onMouseEnter={() => setMouse(index)}>
            <IconCom name={link.icon} />
            <span className="sidebar-text">{link.text}</span>
          </NavLink>
        ))}
      </nav>

      {user && <ProfileCom user={user} />}
    </aside>
  )
}

export default SidebarCom

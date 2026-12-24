import { useEffect, useState } from 'react'
import { useLocation, useOutlet } from 'react-router'
import SidebarCom from '../components/sidebarCom/sidebarCom'
import FishCom from '../components/fishCom/fishCom'
import IconCom from '../components/iconCom/iconCom'
import './HomePage.css'

// Background picture + sidebar + the open section.
// outlet = the component of the route we are on (App.jsx decides which one)
function HomePage() {
  const [open, setOpen] = useState(window.innerWidth > 900)
  const { pathname } = useLocation()
  const outlet = useOutlet()
  const [shown, setShown] = useState({ pathname, outlet }) // the section we see now
  const [home, setHome] = useState({ company: '', user: null })

  useEffect(() => {
    fetch('/api/get_home.php')
      .then((response) => response.json())
      .then((data) => data.ok && setHome(data))
      .catch(() => {}) // the open section shows the connection error
  }, [])

  // A new section was chosen: the old one fades out for 0.25 seconds, then the new one comes in
  useEffect(() => {
    if (pathname === shown.pathname) return
    const wait = setTimeout(() => setShown({ pathname, outlet }), 250)
    return () => clearTimeout(wait)
  }, [pathname, outlet, shown])

  return (
    <div className="home">
      <img
        className="home-picture"
        src="/api/get_image.php?name=background"
        alt=""
        onError={(e) => (e.target.hidden = true)}
      />

      <div className="home-topbar">
        <button onClick={() => setOpen(true)} aria-label="Open menu">
          <IconCom name="menu" />
        </button>
        <strong>{home.company}</strong>
        <FishCom />
      </div>

      <SidebarCom open={open} setOpen={setOpen} company={home.company} user={home.user} />
      {open && <div className="home-shade" onClick={() => setOpen(false)} />}

      <main className="home-page">
        <div className={pathname === shown.pathname ? 'section' : 'section leaving'} key={shown.pathname}>
          {shown.outlet}
        </div>
      </main>
    </div>
  )
}

export default HomePage

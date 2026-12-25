import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import './tabsCom.css'

// On a phone the open tab can be outside the screen. The ref is on the line, not on the tab:
// the tab gets a new ref each time the page is drawn, and then a long page jumps up
const show = (nav) => nav?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' })

// Tabs of one line of the menu. A round blue shape slides from the old tab to the new one.
// tabs = [{ to: '/sale', text: 'New sale' }, { to: '/sale/reserved', text: 'Reserved' }]
function TabsCom({ tabs }) {
  const { pathname, state } = useLocation()
  // useState keeps the first value: while this section fades out, the address is already the next one
  const [chosen] = useState(tabs.findIndex((tab) => tab.to === pathname))
  const [from] = useState(state?.tab ?? chosen)

  return (
    <nav className="tabs" ref={show}>
      <div style={{ '--count': tabs.length, '--chosen': chosen, '--from': from }}>
        {tabs.map((tab, index) => (
          <Link key={tab.to} to={tab.to} state={{ tab: chosen }}
            aria-current={index === chosen ? 'page' : undefined}>
            {tab.text}
          </Link>
        ))}
      </div>
    </nav>
  )
}

export default TabsCom

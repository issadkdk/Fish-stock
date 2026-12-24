import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import './tabsCom.css'

const show = (element) => element?.scrollIntoView({ inline: 'center', block: 'nearest' })

// Tabs of one line of the menu. A round blue shape slides from the old tab to the new one.
// tabs = [{ to: '/sale', text: 'New sale' }, { to: '/sale/reserved', text: 'Reserved' }]
function TabsCom({ tabs }) {
  const { pathname, state } = useLocation()
  // useState keeps the first value: while this section fades out, the address is already the next one
  const [chosen] = useState(tabs.findIndex((tab) => tab.to === pathname))
  const [from] = useState(state?.tab ?? chosen)

  return (
    <nav className="tabs">
      <div style={{ '--count': tabs.length, '--chosen': chosen, '--from': from }}>
        {tabs.map((tab, index) => (
          <Link key={tab.to} to={tab.to} state={{ tab: chosen }}
            aria-current={index === chosen ? 'page' : undefined} ref={index === chosen ? show : undefined}>
            {tab.text}
          </Link>
        ))}
      </div>
    </nav>
  )
}

export default TabsCom

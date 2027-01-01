import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import DayReport from '../dayReport/dayReport'
import ForkliftForm from '../forkliftForm/forkliftForm'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../dashboardCom/dashboardCom.css'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import './forkliftsList.css'

// The 3D is a big file, so it comes after the page. If it does not come, the icon stays in its place
const NoView = () => <IconCom name="forklift" />
const ForkliftView = lazy(() => import('../forkliftView/forkliftView').catch(() => ({ default: NoView })))

// The machine on the right of the pages. fuel = diesel or gas, lifts = +1 each time the forks must go up and down
// While a page goes out the address is already the next one, so the new type comes in right away
export function ForkliftPlace({ fuel, lifts }) {
  const { pathname } = useLocation()
  const type = { '/forklifts': 'diesel', '/forklifts/gas': 'gas' }[pathname] ?? fuel

  return (
    <div className={pathname.startsWith('/forklifts') ? 'forklift-place stays' : 'forklift-place'}>
      <Suspense>
        <ForkliftView fuel={type} lifts={lifts} />
      </Suspense>
    </div>
  )
}

// The reminder: Oil in 5 days, Change the oil today, Oil 3 days late. PHP writes it, and it is null when there is more time
export function OilLabel({ forklift }) {
  return forklift.oil_alert && <span className={forklift.oil_late ? 'oil-label late' : 'oil-label'}>{forklift.oil_alert}</span>
}

// The forklifts of one type, and on the right the machine itself
// fuel = diesel or gas: the open tab. tabs = [{ to: '/forklifts', text: 'Diesel' }, { to: '/forklifts/gas', text: 'Gas' }]
function ForkliftsList({ fuel, tabs }) {
  const { state, key } = useLocation() // state.message = what we saved just now. key is new after each save
  const navigate = useNavigate()
  const [forklifts, setForklifts] = useState(null)
  const [isAdding, setIsAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_forklifts.php?fuel=' + fuel)
      .then((response) => response.json())
      .then((data) => {
        setError(data.ok ? '' : data.error)
        if (data.ok) setForklifts(data.forklifts)
      })
      .catch(() => setError('No connection. Try again.'))
  }, [fuel, key])

  // We go to the tab of this type, and we read the list again
  const goTo = (type, message) => {
    const [from, to] = [fuel, type].map((item) => (item === 'gas' ? 1 : 0))
    navigate(tabs[to].to, { replace: true, state: { tab: from, message } })
  }

  const handleAdded = (name, type) => {
    setIsAdding(false)
    goTo(type, `Saved. ${name} is added.`)
  }

  const handleRestore = async (forklift) => {
    setError('')
    setSaving(true)
    try {
      const response = await fetch('/api/update_forklift.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: forklift.id, action: 'restore' }),
      })
      const data = await response.json()
      if (data.ok) goTo(fuel, `${forklift.name} is back.`)
      else setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  const shown = forklifts?.filter((item) => !item.archived) ?? []
  const archived = forklifts?.filter((item) => item.archived) ?? []

  return (
    <div className="forklifts">
      <TabsCom tabs={tabs} />

      <ForkliftPlace fuel={fuel} />

      <div className="page">
        <header>
          <div><h1>Forklifts</h1></div>
          <button className="button blue" onClick={() => setIsAdding(true)}><IconCom name="plus" /> Add forklift</button>
        </header>

        {state?.message && !isAdding && <p className="message" role="status">{state.message}</p>}
        {error && <p className="message error" role="alert">{error}</p>}

        {isAdding && (
          <div className="box">
            <ForkliftForm forklift={{ fuel }} onSaved={handleAdded} onClose={() => setIsAdding(false)} />
          </div>
        )}

        {!forklifts && !error && <LoadingCom />}
        {forklifts && shown.length === 0 && (
          <p className="box box-empty">No {fuel} forklift yet. Press Add forklift to write the first one.</p>
        )}

        {shown.length > 0 && (
          <ul className="forklift-cards">
            {shown.map((item) => (
              <li key={item.id}>
                <Link className="box" to={'/forklifts/' + item.id}>
                  <div className="forklift-name">
                    <h2>{item.name}</h2>
                    <OilLabel forklift={item} />
                  </div>
                  <small>{item.model}</small>
                  <dl>
                    <div><dt>Next oil change</dt><dd>{item.next_oil ?? 'No reminder'}</dd></div>
                    <div className={item.broken > 0 ? 'broken' : ''}><dt>Open damages</dt><dd>{item.broken}</dd></div>
                    <div><dt>Fuel this month</dt><dd>{item.amount.toLocaleString('en')} {fuel === 'gas' ? 'kg' : 'L'}</dd></div>
                  </dl>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {forklifts && (
          <DayReport title={(fuel === 'gas' ? 'Gas' : 'Diesel') + ' forklifts, daily report'} path="/api/get_forklifts_day_pdf.php" values={{ fuel }} />
        )}

        {archived.length > 0 && (
          <details className="box forklifts-archived">
            <summary>Archived ({archived.length}) <IconCom name="arrow" /></summary>
            <ul className="box-list">
              {archived.map((item) => (
                <li key={item.id}>
                  <Link to={'/forklifts/' + item.id}>
                    {item.name}
                    <small>{item.model}</small>
                  </Link>
                  <button className="button blue" disabled={saving} onClick={() => handleRestore(item)}>
                    {saving ? 'Saving...' : 'Restore'}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  )
}

export default ForkliftsList

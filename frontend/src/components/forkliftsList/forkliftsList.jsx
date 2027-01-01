import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import ForkliftForm from '../forkliftForm/forkliftForm'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../dashboardCom/dashboardCom.css'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import './forkliftsList.css'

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

      <div className="forklift-place"><IconCom name="forklift" /></div>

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
                  <h2>{item.name}</h2>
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

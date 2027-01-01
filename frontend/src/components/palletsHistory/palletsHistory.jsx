import { useState } from 'react'
import IconCom from '../iconCom/iconCom'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import './palletsHistory.css'

const number = (value) => value.toLocaleString('en')

const kinds = {
  in: { text: 'Came in', icon: 'plus' },
  out: { text: 'Went out', icon: 'minus' },
  broken: { text: 'Broken', icon: 'damage' },
  count: { text: 'Counted', icon: 'count' },
}

// +10, -5, or for a count the number before and after: 48 → 50
const change = ({ kind, pallets, counted }) => {
  if (kind === 'count') return `${number(counted - pallets)} → ${number(counted)}`
  return (pallets > 0 ? '+' : '') + number(pallets)
}

// A broken pallet has its own PDF, with its photo
const pdfOf = (item) => (item.kind === 'broken' ? '/api/get_broken_pallet_pdf.php?id=' : '/api/get_pallet_movement_pdf.php?id=') + item.id

// The button that cancels a mistake. It asks first, and the movement stays in the history. The photos use it too
// onCancelled = read the numbers again
export function CancelMovement({ id, text = 'Cancel', onCancelled }) {
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleCancel = async () => {
    setError('')
    setSaving(true)
    try {
      const response = await fetch('/api/update_pallet_movement.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      const data = await response.json()
      if (data.ok) return onCancelled()
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  const handleClose = () => {
    setAsking(false)
    setError('')
  }

  if (!asking) return <button type="button" className="button" onClick={() => setAsking(true)}>{text}</button>

  return (
    <div className="cancel-ask">
      {error ? <p className="message error" role="alert">{error}</p> : (
        <>
          <b>Are you sure?</b>
          <button type="button" className="button blue" onClick={handleCancel} disabled={saving}>
            {saving ? 'Saving...' : 'Yes, cancel it'}
          </button>
        </>
      )}
      <button type="button" className="button" onClick={handleClose} disabled={saving} autoFocus>{error ? 'Close' : 'No'}</button>
    </div>
  )
}

// Every movement of the pallets, the newest first. A cancelled one stays here, pale
// movements = from get_pallets.php, 200 at most. total = how many there are really
function PalletsHistory({ movements, total, onCancelled }) {
  return (
    <div className="box">
      <h2>History</h2>
      {movements.length === 0 && <p className="box-empty">Nothing came in, went out or was counted in this time.</p>}

      <ul className="box-list">
        {movements.map((item) => (
          <li className={'pallet-line ' + item.kind + (item.cancelled ? ' cancelled' : '')} key={item.id}>
            <span className="pickup-letter"><IconCom name={kinds[item.kind].icon} /></span>
            <span>
              <b>{item.name}</b>
              <small>{item.date}</small>
            </span>
            <span className="pallet-change">
              <b>{change(item)}</b>
              <small>{kinds[item.kind].text}</small>
            </span>
            {item.note && <span className="pallet-note">{item.note}</span>}
            {item.cancelled
              ? <em>Cancelled</em>
              : <CancelMovement id={item.id} onCancelled={onCancelled} />}
            <a className="round-button line-pdf" href={pdfOf(item)} target="_blank"
              aria-label={`PDF of ${item.name}, ${kinds[item.kind].text}, ${item.date}`}>
              <IconCom name="pdf" />
            </a>
          </li>
        ))}
      </ul>

      {total > movements.length && <p className="box-empty">These are the newest {number(movements.length)} of {number(total)}.</p>}
    </div>
  )
}

export default PalletsHistory

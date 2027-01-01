import { useState } from 'react'
import IconCom from '../iconCom/iconCom'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import '../palletsHistory/palletsHistory.css'
import '../brokenList/brokenList.css'
import './repairsList.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC
const photoOf = (item) => '/api/get_image.php?name=forklift&id=' + item.id
const show = (element) => element?.scrollIntoView({ block: 'nearest' }) // on a phone the form opens under the screen

// The damage opens over the page. The browser does the rest: Escape closes it, and the page behind it waits
const showBig = (dialog) => {
  if (dialog && !dialog.open) dialog.showModal()
}

// Cancel a record, or mark a damage as fixed. The answer is the sentence of the error, and it is empty when it is saved
const updateRecord = async (body) => {
  try {
    const response = await fetch('/api/update_forklift_record.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await response.json()
    return data.ok ? '' : data.error
  } catch {
    return 'No connection. Try again.'
  }
}

// The button that cancels a mistake. It asks first, and the record stays in the history. The history uses it too
// onCancelled = read the numbers again
export function CancelRecord({ id, text = 'Cancel', onCancelled }) {
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleCancel = async () => {
    setError('')
    setSaving(true)
    const problem = await updateRecord({ id, action: 'cancel' })
    if (!problem) return onCancelled()
    setError(problem)
    setSaving(false)
  }

  if (!asking) return <button type="button" className="button" onClick={() => setAsking(true)}>{text}</button>

  return (
    <div className="cancel-ask">
      {error && <p className="message error" role="alert">{error}</p>}
      <b>Are you sure?</b>
      <button type="button" className="button blue" onClick={handleCancel} disabled={saving}>
        {saving ? 'Saving...' : 'Yes, cancel it'}
      </button>
      <button type="button" className="button" onClick={() => setAsking(false)} disabled={saving} autoFocus>No</button>
    </div>
  )
}

// The day it was fixed, and what was done if we want
function FixForm({ damage, onFixed, onClose }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    const fields = Object.fromEntries(new FormData(event.currentTarget)) // fixed_on and fix_note
    const problem = await updateRecord({ ...fields, id: damage.id, action: 'fix' })
    if (!problem) return onFixed()
    setError(problem)
    setSaving(false)
  }

  return (
    <form className="fix-form" onSubmit={handleSubmit} ref={show}>
      <label className="field">
        Fixed on
        <input type="date" name="fixed_on" defaultValue={today()} min={damage.day} max={today()} required />
      </label>
      <label className="field">
        What was done
        <textarea name="fix_note" maxLength="1000" placeholder="If you want" />
      </label>
      {error && <p className="message error" role="alert">{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving}>{saving ? 'Saving...' : 'Mark as fixed'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

const RepairLabel = ({ damage }) => (
  <em className={damage.fixed_on ? 'repair-label fixed' : 'repair-label'}>{damage.fixed_on ? 'Fixed' : 'Broken'}</em>
)

// One damage, big, with all its words
function BigDamage({ damage, onClose, onFixed, onCancelled }) {
  const [isFixing, setIsFixing] = useState(false)

  const handleFixed = () => {
    onClose()
    onFixed()
  }

  const handleCancelled = () => {
    onClose()
    onCancelled()
  }

  // a press on the dark part around it closes it too
  return (
    <dialog className={damage.has_photo ? 'broken-big repair-big' : 'broken-big repair-big no-photo'} ref={showBig} aria-label="Damage"
      onClose={onClose} onClick={(event) => event.target === event.currentTarget && event.target.close()}>
      {/* this kind of form only closes its dialog */}
      <form method="dialog">
        <button aria-label="Close"><IconCom name="close" /></button>
      </form>
      <div>
        {damage.has_photo && <img src={photoOf(damage)} alt="The damage" />}
        <div className="broken-words">
          <RepairLabel damage={damage} />
          <h2>{damage.part ?? 'Damage'}</h2>
          <small>{damage.date}</small>
          <p>
            {damage.note}
            {damage.fixed_on && <b>Fixed on {damage.fixed_on}</b>}
            {damage.fix_note}
          </p>
          {isFixing ? <FixForm damage={damage} onFixed={handleFixed} onClose={() => setIsFixing(false)} /> : (
            <div className="form-buttons">
              {!damage.fixed_on && <button type="button" className="button blue" onClick={() => setIsFixing(true)}>Mark as fixed</button>}
              <a className="button" href={'/api/get_damage_pdf.php?id=' + damage.id} target="_blank"><IconCom name="pdf" /> PDF</a>
              <CancelRecord id={damage.id} text="Cancel this report" onCancelled={handleCancelled} />
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}

// What broke in a forklift, the open damages first. A press opens one big
// damages = from get_forklifts.php
function RepairsList({ damages, onFixed, onCancelled }) {
  const [bigId, setBigId] = useState(0) // the big one. 0 = closed
  const big = damages.find((item) => item.id === bigId)

  if (damages.length === 0) return null

  return (
    <div className="box">
      <h2>Damages</h2>
      <ul className="broken-cards repair-cards">
        {damages.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => setBigId(item.id)}>
              {item.has_photo ? <img src={photoOf(item)} alt="" loading="lazy" /> : <IconCom name="damage" />}
              <RepairLabel damage={item} />
              <b>{item.part ?? 'Damage'}</b>
              <span>{item.note}</span>
              <small>{item.date}</small>
            </button>
            <a className="round-button line-pdf" href={'/api/get_damage_pdf.php?id=' + item.id} target="_blank"
              aria-label={`PDF of ${item.part ?? 'Damage'}, ${item.date}`}>
              <IconCom name="pdf" />
            </a>
          </li>
        ))}
      </ul>
      {big && <BigDamage damage={big} onClose={() => setBigId(0)} onFixed={onFixed} onCancelled={onCancelled} />}
    </div>
  )
}

export default RepairsList

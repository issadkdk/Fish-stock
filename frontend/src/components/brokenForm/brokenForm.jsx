import { useState } from 'react'
import IconCom from '../iconCom/iconCom'
import { PalletTypes } from '../palletForm/palletForm'
import '../roomForm/roomForm.css'
import '../moveForm/moveForm.css'
import './brokenForm.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// A UUID for each form. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

// The photo of a phone has 3 to 10 MB. We draw it again: 1200px on its long side, a JPEG under 900 KB.
// The browser reads how the phone was held, so the new photo always stands the right way up
const makeSmall = async (file) => {
  const photo = new Image()
  photo.src = URL.createObjectURL(file)
  await photo.decode() // an error here = this browser can't open it
  const { naturalWidth: wide, naturalHeight: high } = photo
  const canvas = document.createElement('canvas')
  const pen = canvas.getContext('2d')

  for (let side = 1200; ; side *= 0.8) {
    const scale = Math.min(1, side / Math.max(wide, high))
    canvas.width = Math.round(wide * scale)
    canvas.height = Math.round(high * scale)
    pen.fillStyle = 'white' // a PNG can be transparent, and a JPEG can't
    pen.fillRect(0, 0, canvas.width, canvas.height)
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(photo, 0, 0, canvas.width, canvas.height)
    // Still too big? First a lower quality, then a smaller size
    for (const quality of [0.85, 0.7, 0.5]) {
      const small = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality))
      if (small.size < 900000) return small
    }
  }
}

// One broken pallet: its type, a photo, what happened and the day
// types = [{ id: 'vessel', name: 'Vessel pallets', have: 60 }, ...] from get_pallets.php. chosen = the type of the page
// onSaved = close the form and show our message. onRefused = the numbers changed, read them again
function BrokenForm({ types, chosen, onSaved, onRefused, onClose }) {
  const [requestId] = useState(makeId)
  const [type, setType] = useState(chosen)
  const [photo, setPhoto] = useState(null) // the small one: { file, url }
  const [opening, setOpening] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handlePhoto = async (event) => {
    const input = event.target
    if (!input.files[0]) return
    setError('')
    setOpening(true)
    try {
      const file = await makeSmall(input.files[0])
      setPhoto({ file, url: URL.createObjectURL(file) })
    } catch {
      setPhoto(null)
      setError("This browser can't open this photo. Choose another one, a JPG or a PNG.")
      input.value = '' // so the form asks for a photo again
    }
    setOpening(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    const body = new FormData(event.currentTarget) // type, description and date
    body.append('request_id', requestId)
    body.append('photo', photo.file, 'photo.jpg')

    try {
      const response = await fetch('/api/create_broken_pallet.php', { method: 'POST', body })
      const data = await response.json()
      if (data.ok) return onSaved(`Saved. 1 ${type} pallet is broken.`, type)
      setError(data.error)
      onRefused()
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  return (
    <form className="section-form pallet-form" onSubmit={handleSubmit}>
      <h2>Report a broken pallet</h2>

      <PalletTypes types={types} type={type} onChoose={setType} />

      <div className="broken-fields">
        <label className="broken-photo">
          {photo ? <img src={photo.url} alt="The photo you chose" /> : <IconCom name="camera" />}
          {opening ? 'Opening the photo...' : photo ? 'Change the photo' : 'Take a photo or choose one'}
          <input type="file" accept="image/*" required={!photo} disabled={opening} onChange={handlePhoto} />
        </label>
        <label className="field">
          Description
          <textarea name="description" maxLength="1000" placeholder="What happened to it" required />
        </label>
        <label className="field">
          Date
          <input type="date" name="date" defaultValue={today()} min="2000-01-01" max={today()} required />
        </label>
      </div>

      {error && <p className="message error" role="alert" ref={show}>{error}</p>}
      <div className="form-buttons">
        <button className="button blue" disabled={saving || opening}>{saving ? 'Saving...' : 'Report it'}</button>
        <button type="button" className="button" onClick={onClose} disabled={saving}>Close</button>
      </div>
    </form>
  )
}

export default BrokenForm

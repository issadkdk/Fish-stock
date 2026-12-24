import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import LoadingCom from '../loadingCom/loadingCom'

// The rooms we put away. They keep everything, and they can come back any time
function ArchivedRooms() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const [rooms, setRooms] = useState(null) // [{ id: 3, name: 'Room 3', sections: 8 }, ...]
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_rooms.php')
      .then((response) => response.json())
      .then((data) => (data.ok ? setRooms(data.archived) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [])

  const handleRestore = async (room) => {
    setError('')
    setSaving(true)
    try {
      const response = await fetch('/api/restore_room.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: room.id }),
      })
      const data = await response.json()
      if (data.ok) {
        navigate('/rooms/' + room.id, { state: { message: `${room.name} is back.` } })
        return
      }
      setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  if (!rooms) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  return (
    <div className="page">
      <header>
        <h1>Archived rooms</h1>
      </header>

      {state?.message && <p className="message" role="status">{state.message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}

      <div className="box">
        {rooms.length === 0 && (
          <p className="box-empty">No archived rooms. To archive an empty room, open it and press Archive.</p>
        )}
        <ul className="box-list">
          {rooms.map((room) => (
            <li key={room.id}>
              <span>
                {room.name}
                <small>{room.sections} sections</small>
              </span>
              <button className="button blue" disabled={saving} onClick={() => handleRestore(room)}>
                {saving ? 'Saving...' : 'Restore'}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default ArchivedRooms

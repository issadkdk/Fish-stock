// rooms = [{ id: 1, name: 'Room 1', cartons: 6420, temp: -19.2 }, ...]
function RoomsList({ rooms }) {
  const total = rooms.reduce((sum, room) => sum + room.cartons, 0) || 1 // 1, so we never divide by 0

  return (
    <div className="box">
      <h2>Cold rooms</h2>
      {rooms.length === 0 && <p className="box-empty">No rooms yet. Add the first one in Rooms.</p>}
      <ul className="box-list">
        {rooms.map((room, index) => (
          <li key={room.id} className="room">
            <span>
              {room.name}
              <small>{room.cartons.toLocaleString('en')} cartons</small>
            </span>
            <b>{room.temp === null ? 'No reading' : room.temp.toFixed(1) + ' °C'}</b>
            <div className="room-line">
              <div style={{ width: (room.cartons / total) * 100 + '%', animationDelay: 0.9 + index * 0.15 + 's' }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default RoomsList

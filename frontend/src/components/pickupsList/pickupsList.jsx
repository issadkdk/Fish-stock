import { Link } from 'react-router'
import '../reservedList/reservedList.css'

// pickups = [{ id: 1, customer: 'Customer A', cartons: 320, product: 'HM 25+' }, ...]
// Press one: the Reserved tab opens on its line
function PickupsList({ pickups }) {
  return (
    <div className="box">
      <h2>Reserved, to collect</h2>
      {pickups.length === 0 && <p className="box-empty">No reserved cartons are waiting.</p>}
      <ul className="box-list">
        {pickups.map((pickup) => (
          <li key={pickup.id}>
            <Link className="pickup-link" to="/sale/reserved" state={{ item: pickup.id }}>
              <span className="pickup-letter">{pickup.customer[0]}</span>
              <span className="pickup-name">
                {pickup.customer}
                <small>{pickup.product}</small>
              </span>
              <b>{pickup.cartons.toLocaleString('en')}</b>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default PickupsList

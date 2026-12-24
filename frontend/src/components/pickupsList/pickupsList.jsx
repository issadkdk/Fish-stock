// pickups = [{ id: 1, customer: 'Customer A', cartons: 320, product: 'HM 25+' }, ...]
function PickupsList({ pickups }) {
  return (
    <div className="box">
      <h2>Reserved, to collect</h2>
      {pickups.length === 0 && <p className="box-empty">No reserved cartons are waiting.</p>}
      <ul className="box-list">
        {pickups.map((pickup) => (
          <li key={pickup.id}>
            <span className="pickup-letter">{pickup.customer[0]}</span>
            <span className="pickup-name">
              {pickup.customer}
              <small>{pickup.product}</small>
            </span>
            <b>{pickup.cartons.toLocaleString('en')}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default PickupsList

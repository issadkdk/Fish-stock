import { useState } from 'react'
import IconCom from '../iconCom/iconCom'
import SectionPicker from '../sectionPicker/sectionPicker'
import './saleLine.css'

// One product of the sale: which lot, how many cartons, and for a direct sale the sections they leave from.
// line = { product: 'HM 25+ (50-60)', lot: 4, cartons: '620', places: [...] }
// lots = everything we can sell, the oldest arrival first
function SaleLine({ line, number, lots, direct, onChange, onRemove }) {
  const [newest, setNewest] = useState(false) // which arrival comes first
  const change = (news) => onChange({ ...line, ...news })

  const products = [...new Set(lots.map((item) => item.product))].sort()
  const own = lots.filter((item) => item.product === line.product)
  const shown = newest ? [...own].reverse() : own
  const lot = own.find((item) => item.id === line.lot)

  // When all the cartons of the lot are in one section, that section is chosen too
  const choose = (product, item) => {
    const rooms = item?.rooms ?? []
    const only = rooms.length === 1 && rooms[0].sections.length === 1
    change({
      product,
      lot: item?.id ?? '',
      places: [{
        room: only ? String(rooms[0].id) : '',
        section: only ? String(rooms[0].sections[0].id) : '',
        cartons: line.cartons,
      }],
    })
  }

  // A product with one lot: nothing to choose
  const handleProduct = (product) => {
    const items = lots.filter((item) => item.product === product)
    choose(product, items.length === 1 ? items[0] : null)
  }

  // One section only: all the cartons leave from it, so nobody writes the number twice
  const handleCartons = (cartons) =>
    change({ cartons, places: line.places.length === 1 ? [{ ...line.places[0], cartons }] : line.places })

  return (
    <div className="box sale-line">
      <h2>
        Line {number}
        {onRemove && (
          <button type="button" className="round-button" onClick={onRemove} aria-label={'Remove line ' + number}>
            <IconCom name="close" />
          </button>
        )}
      </h2>

      <label className="field">
        Product
        <select value={line.product} onChange={(event) => handleProduct(event.target.value)} required>
          <option value="">Choose</option>
          {products.map((product) => <option key={product}>{product}</option>)}
        </select>
      </label>

      {line.product && (
        <fieldset className="lots stock">
          <legend>Which lot</legend>
          {own.length > 1 && (
            <button type="button" className="button" onClick={() => setNewest(!newest)}>
              <IconCom name="sort" /> {newest ? 'Newest arrival first' : 'Oldest arrival first'}
            </button>
          )}
          {shown.map((item) => (
            <label className="lot" key={item.id}>
              <input type="radio" name={'lot' + line.key} checked={line.lot === item.id}
                onChange={() => choose(line.product, item)} required />
              <span>
                <b>{item.vessel}</b>, {item.kg} kg
                <small className="stock-dates">
                  <span>Arrived {item.arrival}</span>
                  <span>Made {item.production}</span>
                  <span>Expires {item.expiry}</span>
                </small>
                {item.days_left < 0 && <span className="expired">Expired</span>}
                {item.days_left >= 0 && item.days_left <= 90 && <span className="near">{item.days_left} days left</span>}
              </span>
              <span className="lot-cartons">
                <b>{item.cartons.toLocaleString('en')}</b>
                <small>to sell</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {lot?.days_left < 0 && <p className="message warning">This lot is expired. You can still sell it.</p>}

      {lot && (
        <>
          <div className="sale-count">
            <label className="field">
              Cartons
              <input type="number" min="1" max={lot.cartons} step="1" inputMode="numeric" value={line.cartons}
                onChange={(event) => handleCartons(event.target.value)} required />
            </label>
            <p>
              <b>{((line.cartons * lot.kg) / 1000).toLocaleString('en', { maximumFractionDigits: 2 })}</b> tons
            </p>
          </div>
          {direct && (
            <SectionPicker places={line.places} total={line.cartons} from={lot.rooms}
              onChange={(places) => change({ places })} />
          )}
        </>
      )}
    </div>
  )
}

export default SaleLine

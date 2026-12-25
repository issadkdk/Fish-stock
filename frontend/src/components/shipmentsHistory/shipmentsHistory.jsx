import { useEffect, useState } from 'react'
import CorrectionForm from '../correctionForm/correctionForm'
import EditShipment from '../editShipment/editShipment'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../reservedList/reservedList.css'
import './shipmentsHistory.css'

const types = { vessel: 'Vessel', container: 'Container', opening: 'Opening stock' }

// One import, open under its line. reads = +1 after each save, so we read it again
function ShipmentDetails({ id, reads, onMessage, onSaved }) {
  const [shipment, setShipment] = useState(null)
  const [action, setAction] = useState('') // the open form: 'edit' or 'fix'
  const [refused, setRefused] = useState(0) // +1 = a number changed before our save, so we read it again
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_shipments.php?id=' + id)
      .then((response) => response.json())
      .then((data) => (data.ok ? setShipment(data.shipment) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [id, reads, refused])

  const handleAction = (name) => {
    setAction(name)
    onMessage('') // the message of the last save goes away
  }

  const handleSaved = (message) => {
    setAction('')
    onSaved(message)
  }

  if (error) return <p className="message error" role="alert">{error}</p>
  if (!shipment) return <p className="box-empty" role="status">Opening...</p>
  if (action) {
    return (
      <div className="history-open">
        {action === 'edit'
          ? <EditShipment shipment={shipment} onSaved={handleSaved} onClose={() => setAction('')} />
          : <CorrectionForm shipment={shipment} onSaved={handleSaved} onRefused={() => setRefused(refused + 1)}
            onClose={() => setAction('')} />}
      </div>
    )
  }

  // an old import with nothing left in the rooms has no label
  const inRooms = shipment.in_rooms > 0

  return (
    <div className="history-open">
      <dl className="history-facts">
        <div>
          <dt>Type</dt>
          <dd>{types[shipment.type]}</dd>
        </div>
        {shipment.reference && (
          <div>
            <dt>Reference</dt>
            <dd>{shipment.reference}</dd>
          </div>
        )}
        <div>
          <dt>Produced</dt>
          <dd>{shipment.produced_on}</dd>
        </div>
        <div>
          <dt>Expires</dt>
          <dd>
            {shipment.expires_on}
            {inRooms && shipment.days_left < 0 && <span className="expired">Expired</span>}
            {inRooms && shipment.days_left >= 0 && shipment.days_left <= 90 && (
              <span className="near">{shipment.days_left} days left</span>
            )}
          </dd>
        </div>
      </dl>

      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Received</th>
            <th>Sold</th>
            <th>To sell</th>
          </tr>
        </thead>
        <tbody>
          {shipment.lots.map((lot) => (
            <tr key={lot.id}>
              <td>{lot.product.code}<small>{lot.kg} kg</small></td>
              <td>{lot.received.toLocaleString('en')}</td>
              <td>{lot.sold.toLocaleString('en')}</td>
              <td>{lot.left.toLocaleString('en')}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="form-buttons">
        <button className="button" onClick={() => handleAction('edit')}><IconCom name="edit" /> Edit</button>
        <button className="button" onClick={() => handleAction('fix')}><IconCom name="fix" /> Fix a number</button>
        <a className="button" href={'/api/get_shipment_pdf.php?id=' + id} target="_blank"><IconCom name="pdf" /> PDF</a>
      </div>
    </div>
  )
}

// All the imports, the newest first. Press one to open it
function ShipmentsHistory({ tabs }) {
  const [filter, setFilter] = useState({ find: '', date: '' })
  const [data, setData] = useState(null) // { shipments, total, filter }
  const [open, setOpen] = useState(null) // the id of the open import
  const [reads, setReads] = useState(0) // +1 = read everything again
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let old = false // the filter changed before the answer came
    // we wait a moment while somebody writes, so we don't ask after each letter
    const timer = setTimeout(() => {
      fetch('/api/get_shipments.php?' + new URLSearchParams(filter))
        .then((response) => response.json())
        .then((result) => {
          if (old) return
          if (result.ok) setData({ ...result, filter })
          else setError(result.error)
        })
        .catch(() => {
          if (!old) setError('No connection. Try again.')
        })
    }, filter.find ? 300 : 0)

    return () => {
      old = true
      clearTimeout(timer)
    }
  }, [filter, reads])

  const change = (news) => {
    setFilter({ ...filter, ...news })
    setOpen(null)
    setMessage('')
    setError('')
  }

  const handleOpen = (id) => {
    setOpen(open === id ? null : id)
    setMessage('')
  }

  const handleSaved = (text) => {
    setMessage(text)
    setReads(reads + 1)
    window.scrollTo(0, 0)
  }

  if (!data) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  const { shipments, total } = data
  const filtered = filter.find.trim() || filter.date

  return (
    <div className="page">
      <header>
        <h1>Imports</h1>
      </header>
      <TabsCom tabs={tabs} />

      <div className="history-find">
        <label className="field">
          Number, vessel or reference
          <input type="search" value={filter.find} placeholder="Like 12 or Ocean Star" autoComplete="off"
            onChange={(event) => change({ find: event.target.value })} />
        </label>
        <label className="field">
          Arrival date
          <input type="date" value={filter.date} onChange={(event) => change({ date: event.target.value })} />
        </label>
      </div>

      {message && <p className="message" role="status">{message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}

      {/* light = the new answer did not come yet */}
      <div className={'box stock history' + (data.filter === filter ? '' : ' waiting')}>
        {shipments.length === 0 && (
          <p className="box-empty" role="status">
            {filtered ? 'No import like this. Try another number, name or date.' : 'No import yet. Save the first one in New import, and it stays here.'}
          </p>
        )}
        {shipments.length > 0 && (
          <p className="history-total" role="status">
            <span><b>{total.count.toLocaleString('en')}</b> {total.count === 1 ? 'import' : 'imports'}</span>
            <span><b>{total.cartons.toLocaleString('en')}</b> cartons</span>
            <span><b>{total.tons.toLocaleString('en')}</b> tons</span>
          </p>
        )}

        <ul className="box-list">
          {shipments.map((shipment) => (
            <li className="reserved-item" key={shipment.id}>
              <button className="pickup-link" aria-expanded={open === shipment.id}
                onClick={() => handleOpen(shipment.id)}>
                <span className="pickup-name">
                  <b>{shipment.vessel}</b>
                  <small>Import #{shipment.id}, {shipment.arrived_on}</small>
                  {shipment.type === 'opening' && <small>Opening stock</small>}
                </span>
                <span className="reserved-left">
                  <b>{shipment.cartons.toLocaleString('en')}</b>
                  <small>{shipment.tons.toFixed(1)} tons</small>
                </span>
                <IconCom name="arrow" />
              </button>
              {open === shipment.id && <ShipmentDetails id={shipment.id} reads={reads} onMessage={setMessage} onSaved={handleSaved} />}
            </li>
          ))}
        </ul>

        {total.count > shipments.length && (
          <p className="box-empty">These are the newest {shipments.length}. Write a number or choose a date to find an older one.</p>
        )}
      </div>
    </div>
  )
}

export default ShipmentsHistory

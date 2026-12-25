import { useEffect, useState } from 'react'
import CorrectionForm from '../correctionForm/correctionForm'
import EditSale from '../editSale/editSale'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../reservedList/reservedList.css'
import '../shipmentsHistory/shipmentsHistory.css'
import './salesHistory.css'

// One sale, open under its line. reads = +1 after each save, so we read it again
function SaleDetails({ id, reads, onMessage, onSaved }) {
  const [sale, setSale] = useState(null)
  const [action, setAction] = useState('') // the open form: 'edit' or 'fix'
  const [refused, setRefused] = useState(0) // +1 = a number changed before our save, so we read it again
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_sales.php?id=' + id)
      .then((response) => response.json())
      .then((data) => (data.ok ? setSale(data.sale) : setError(data.error)))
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
  if (!sale) return <p className="box-empty" role="status">Opening...</p>
  if (action) {
    return (
      <div className="history-open">
        {action === 'edit'
          ? <EditSale sale={sale} onSaved={handleSaved} onClose={() => setAction('')} />
          : <CorrectionForm sale={sale} onSaved={handleSaved} onRefused={() => setRefused(refused + 1)}
            onClose={() => setAction('')} />}
      </div>
    )
  }

  return (
    <div className="history-open">
      <dl className="history-facts">
        <div>
          <dt>Type</dt>
          <dd>{sale.type === 'direct' ? 'Direct' : 'Reserved'}</dd>
        </div>
        <div>
          <dt>Phone</dt>
          <dd>{sale.customer.phone ?? 'No phone'}</dd>
        </div>
      </dl>

      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Cartons</th>
            <th>Tons</th>
          </tr>
        </thead>
        <tbody>
          {sale.items.map((item) => (
            <tr key={item.id}>
              <td>
                {item.product}
                <small>{item.vessel}, {item.kg} kg</small>
                {item.pickups.map((pickup) => (
                  <small className="sale-pickup" key={pickup.id}>
                    <span>{pickup.collected_on}:</span>{' '}
                    <span>{pickup.cartons.toLocaleString('en')} from {pickup.room}, {pickup.section}</span>
                  </small>
                ))}
                {item.waiting > 0 && (
                  <small className="sale-pickup waiting">{item.waiting.toLocaleString('en')} still to collect</small>
                )}
              </td>
              <td>{item.cartons.toLocaleString('en')}</td>
              <td>{item.tons.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="form-buttons">
        <button className="button" onClick={() => handleAction('edit')}><IconCom name="edit" /> Edit</button>
        <button className="button" onClick={() => handleAction('fix')}><IconCom name="fix" /> Fix a number</button>
        <a className="button" href={'/api/get_sale_pdf.php?id=' + id} target="_blank"><IconCom name="pdf" /> PDF</a>
      </div>
    </div>
  )
}

// All the sales, the newest first. Press one to open it. Choose a customer to see only their sales
function SalesHistory({ tabs }) {
  const [filter, setFilter] = useState({ find: '', date: '', customer: '' })
  const [customers, setCustomers] = useState([])
  const [data, setData] = useState(null) // { sales, total, filter }
  const [open, setOpen] = useState(null) // the id of the open sale
  const [reads, setReads] = useState(0) // +1 = read everything again
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_customers.php')
      .then((response) => response.json())
      .then((result) => (result.ok ? setCustomers(result.customers) : setError(result.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [reads])

  useEffect(() => {
    let old = false // the filter changed before the answer came
    // we wait a moment while somebody writes, so we don't ask after each letter
    const timer = setTimeout(() => {
      fetch('/api/get_sales.php?' + new URLSearchParams(filter))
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

  const { sales, total } = data
  const filtered = filter.find.trim() || filter.date || filter.customer

  return (
    <div className="page">
      <header>
        <h1>Sales</h1>
      </header>
      <TabsCom tabs={tabs} />

      <div className="history-find">
        <label className="field">
          Number, customer or vessel
          <input type="search" value={filter.find} placeholder="Like 34 or Kofi" autoComplete="off"
            onChange={(event) => change({ find: event.target.value })} />
        </label>
        <label className="field">
          Sale date
          <input type="date" value={filter.date} onChange={(event) => change({ date: event.target.value })} />
        </label>
        <label className="field">
          Customer
          <select value={filter.customer} onChange={(event) => change({ customer: event.target.value })}>
            <option value="">All customers</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}{customer.phone && ', ' + customer.phone}
              </option>
            ))}
          </select>
        </label>
      </div>

      {message && <p className="message" role="status">{message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}

      {/* light = the new answer did not come yet */}
      <div className={'box stock history' + (data.filter === filter ? '' : ' waiting')}>
        {sales.length === 0 && (
          <p className="box-empty" role="status">
            {filtered ? 'No sale like this. Try another number, name or date.' : 'No sale yet. Save the first one in New sale, and it stays here.'}
          </p>
        )}
        {sales.length > 0 && (
          <p className="history-total" role="status">
            <span><b>{total.count.toLocaleString('en')}</b> {total.count === 1 ? 'sale' : 'sales'}</span>
            <span><b>{total.cartons.toLocaleString('en')}</b> cartons</span>
            <span><b>{total.tons.toLocaleString('en')}</b> tons</span>
          </p>
        )}

        <ul className="box-list">
          {sales.map((sale) => (
            <li className="reserved-item" key={sale.id}>
              <button className="pickup-link" aria-expanded={open === sale.id}
                onClick={() => handleOpen(sale.id)}>
                <span className="pickup-name">
                  <b>{sale.customer}</b>
                  <small>Sale #{sale.id}, {sale.sold_on}</small>
                  {sale.waiting > 0 && <small>{sale.waiting.toLocaleString('en')} still to collect</small>}
                </span>
                <span className="reserved-left">
                  <b>{sale.cartons.toLocaleString('en')}</b>
                  <small>{sale.tons.toFixed(1)} tons</small>
                </span>
                <IconCom name="arrow" />
              </button>
              {open === sale.id && <SaleDetails id={sale.id} reads={reads} onMessage={setMessage} onSaved={handleSaved} />}
            </li>
          ))}
        </ul>

        {total.count > sales.length && (
          <p className="box-empty">These are the newest {sales.length}. Write a number or choose a date to find an older one.</p>
        )}
      </div>
    </div>
  )
}

export default SalesHistory

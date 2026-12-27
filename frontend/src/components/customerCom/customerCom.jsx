import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import { ReservedLine } from '../reservedList/reservedList'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import './customerCom.css'

const number = (value) => value.toLocaleString('en', { maximumFractionDigits: 5 }) // tons keep all their decimals
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// One customer: his cartons that are still with us, what he took day by day, and everything he bought
function CustomerCom() {
  const { id } = useParams()
  const [data, setData] = useState(null) // { customer, days, purchases, items }. items = his open lines
  const [reads, setReads] = useState(0) // +1 = read everything again
  const [open, setOpen] = useState(null) // the open line
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all(['get_customers.php?id=' + id, 'get_reserved.php']
      .map((path) => fetch('/api/' + path).then((response) => response.json())))
      .then(([result, reserved]) => {
        if (!result.ok || !reserved.ok) return setError(result.error ?? reserved.error)
        const items = reserved.customers.find((customer) => customer.id === result.customer.id)?.items ?? []
        setData({ ...result, items })
        setError('')
      })
      .catch(() => setError('No connection. Try again.'))
  }, [id, reads])

  const handleOpen = (item) => {
    setOpen(open === item ? null : item)
    setMessage('')
  }

  const handleSaved = (item) => {
    setOpen(null)
    setMessage(`Saved. ${data.customer.name} collected ${item.product}.`)
    setReads(reads + 1)
    window.scrollTo(0, 0)
  }

  if (!data) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  const { customer, days, purchases, items } = data
  // The save was refused and the line is not there any more: another phone collected all of it
  const gone = open && !items.some((item) => item.id === open)

  // The lines of one day go together: [{ date: '3 Dec 2026', lines: [...] }, ...]
  const dates = [...new Set(days.map((line) => line.date))]
    .map((date) => ({ date, lines: days.filter((line) => line.date === date) }))

  return (
    <div className="page customer">
      <Link className="button" to="/sale/customers"><IconCom name="arrow" /> Back to Customers</Link>
      <header>
        <div>
          <h1>{customer.name}</h1>
          <p>{customer.phone ?? 'No phone'}</p>
        </div>
        <a className="button" href={'/api/get_customer_pdf.php?id=' + customer.id} target="_blank"><IconCom name="pdf" /> PDF</a>
      </header>

      {message && <p className="message" role="status">{message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}
      {gone && <p className="message error" role="alert" ref={show}>Not saved. All the cartons of this line are already collected.</p>}

      {customer.reserved > 0 && (
        <>
          <dl className="box customer-numbers">
            <div><dt>Reserved</dt><dd>{number(customer.reserved)}</dd></div>
            <div><dt>Taken</dt><dd>{number(customer.taken)}</dd></div>
            <div><dt>Left</dt><dd>{number(customer.left)}</dd></div>
          </dl>

          <div className="box stock">
            <h2>Stock of {customer.name}</h2>
            {items.length === 0 && <p className="box-empty">All collected</p>}
            <ul className="box-list">
              {items.map((item) => (
                <ReservedLine key={item.id} item={item} open={open === item.id} onOpen={() => handleOpen(item.id)}
                  onSaved={() => handleSaved(item)} onRefused={() => setReads(reads + 1)} />
              ))}
            </ul>
          </div>

          <div className="box stock">
            <h2>What was taken</h2>
            {dates.length === 0 && <p className="box-empty">Nothing was taken yet.</p>}
            {dates.map(({ date, lines }) => (
              <section key={date}>
                <h3>{date} <span>{number(lines.reduce((sum, line) => sum + line.cartons, 0))} cartons</span></h3>
                <ul className="box-list">
                  {lines.map((line) => (
                    <li key={line.id}>
                      <span>
                        {line.product}
                        <small>{line.vessel}, {line.kg} kg</small>
                        <small>From {line.room}, {line.section}. Sale #{line.sale}</small>
                      </span>
                      <b>{number(line.cartons)}</b>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      <div className="box stock">
        <h2>Purchases</h2>
        {purchases.length === 0 && <p className="box-empty">No purchase yet. Each sale to this customer comes here.</p>}
        <ul className="box-list">
          {purchases.map((line) => (
            <li key={line.id}>
              <span>
                {line.product}
                <small>{line.vessel}, {line.kg} kg</small>
                <small>{line.date}, Sale #{line.sale}, {line.type === 'direct' ? 'Direct' : 'Reserved'}</small>
              </span>
              <span className="reserved-left">
                <b>{number(line.cartons)}</b>
                <small>{number(line.tons)} tons</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default CustomerCom

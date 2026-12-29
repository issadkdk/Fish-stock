import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import { ReservedLine } from '../reservedList/reservedList'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../importForm/importForm.css'
import './customerCom.css'

const number = (value) => value.toLocaleString('en', { maximumFractionDigits: 5 }) // tons keep all their decimals
const total = (lines) => lines.reduce((sum, line) => sum + line.cartons, 0)
const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// One customer: his numbers, his cartons that are still with us, each sale, and what he took day by day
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

  // The lines of one sale go together, the newest sale first. taken = what he took from this sale
  const sales = [...new Set(purchases.map((line) => line.sale))].map((sale) => ({
    id: sale,
    lines: purchases.filter((line) => line.sale === sale),
    taken: total(days.filter((line) => line.sale === sale)),
  }))

  // The lines of one day go together: [{ date: '3 Dec 2026', lines: [...] }, ...]
  const dates = [...new Set(days.map((line) => line.date))]
    .map((date) => ({ date, lines: days.filter((line) => line.date === date) }))

  return (
    <div className="page customer">
      <Link className="button" to="/customers"><IconCom name="arrow" /> Back to Customers</Link>
      <header>
        <div>
          <h1>{customer.name}</h1>
          <p>{customer.phone ?? 'No phone'}</p>
        </div>
        <Link className="button blue" to={'/sale?customer=' + customer.id}><IconCom name="sale" /> New sale</Link>
        <a className="button" href={'/api/get_customer_pdf.php?id=' + customer.id} target="_blank"><IconCom name="pdf" /> PDF</a>
      </header>

      {message && <p className="message" role="status">{message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}
      {gone && <p className="message error" role="alert" ref={show}>Not saved. All the cartons of this line are already collected.</p>}

      <dl className="box customer-numbers four">
        <div><dt>Purchases</dt><dd>{number(customer.purchases)}</dd></div>
        <div><dt>Cartons bought</dt><dd>{number(customer.bought)}</dd></div>
        <div><dt>Tons</dt><dd>{number(customer.tons)}</dd></div>
        <div><dt>Last purchase</dt><dd>{customer.last_purchase ?? 'None yet'}</dd></div>
      </dl>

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
        </>
      )}

      <div className="box stock">
        <h2>Purchases</h2>
        {sales.length === 0 && <p className="box-empty">No purchase yet. Each sale to this customer comes here.</p>}
        {sales.map(({ id: sale, lines, taken }) => (
          <section key={sale}>
            <h3>
              <span className="pickup-name">
                Sale #{sale}
                <small>{lines[0].date}, {lines[0].type === 'direct' ? 'Direct' : 'Reserved'}</small>
                {lines[0].type === 'reserved' && <small>Taken {number(taken)}, left {number(total(lines) - taken)}</small>}
              </span>
              <span className="reserved-left">{number(total(lines))}<small>cartons</small></span>
              <a className="round-button" href={'/api/get_sale_pdf.php?id=' + sale} target="_blank" aria-label={'PDF of sale #' + sale}>
                <IconCom name="pdf" />
              </a>
            </h3>
            <ul className="box-list">
              {lines.map((line) => (
                <li key={line.id}>
                  <span>
                    {line.product}
                    <small>{line.vessel}, {line.kg} kg</small>
                  </span>
                  <span className="reserved-left">
                    <b>{number(line.cartons)}</b>
                    <small>{number(line.tons)} tons</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {customer.reserved > 0 && (
        <div className="box stock">
          <h2>What was taken</h2>
          {dates.length === 0 && <p className="box-empty">Nothing was taken yet.</p>}
          {dates.map(({ date, lines }) => (
            <section key={date}>
              <h3>{date} <span>{number(total(lines))} cartons</span></h3>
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
      )}
    </div>
  )
}

export default CustomerCom

import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../reservedList/reservedList.css'
import '../searchStock/searchStock.css'
import '../customerCom/customerCom.css'

const number = (value) => value.toLocaleString('en', { maximumFractionDigits: 5 }) // tons keep all their decimals

// All the customers by rank: who buys the most often comes first. PHP gives the rank, so a search never changes it.
// Press one to open the page of this customer
function CustomersList() {
  const [customers, setCustomers] = useState(null)
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_customers.php')
      .then((response) => response.json())
      .then((data) => (data.ok ? setCustomers(data.customers) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [])

  if (!customers) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  const sum = (key) => number(customers.reduce((total, customer) => total + customer[key], 0))

  // 0241234567 finds 024 123 4567 too
  const word = text.trim().toLowerCase()
  const digits = word.replaceAll(' ', '')
  const shown = customers
    .filter((customer) => customer.name.toLowerCase().includes(word)
      || (customer.phone ?? '').replaceAll(' ', '').includes(digits))
    .sort((a, b) => a.rank - b.rank)

  return (
    <div className="page">
      <header>
        <div><h1>Customers</h1></div>
        <a className="button" href="/api/get_customers_pdf.php" target="_blank"><IconCom name="pdf" /> PDF</a>
      </header>

      <dl className="box customer-numbers">
        <div><dt>Customers</dt><dd>{number(customers.length)}</dd></div>
        <div><dt>Cartons bought</dt><dd>{sum('bought')}</dd></div>
        <div><dt>Cartons left with us</dt><dd>{sum('left')}</dd></div>
      </dl>

      {customers.length > 0 && (
        <label className="search-field">
          <IconCom name="search" />
          <input type="search" value={text} placeholder="Name or phone" aria-label="Name or phone" autoComplete="off"
            onChange={(event) => setText(event.target.value)} />
        </label>
      )}

      <div className="box stock">
        {shown.length === 0 && (
          <p className="box-empty" role="status">
            {customers.length === 0
              ? 'No customer yet. Each customer comes here after the first sale.'
              : `No customer has "${text.trim()}" in the name or the phone. Try fewer letters.`}
          </p>
        )}
        <ul className="box-list customers-list">
          {shown.map((customer) => (
            <li key={customer.id}>
              <Link className="pickup-link search-place" to={'/customers/' + customer.id}>
                <span className="pickup-letter">{customer.rank}</span>
                <span className="pickup-name">
                  <b>{customer.name}</b>
                  <small>{customer.phone ?? 'No phone'}</small>
                  <small>
                    {number(customer.purchases)} {customer.purchases === 1 ? 'purchase' : 'purchases'}
                    {customer.last_purchase && `, last on ${customer.last_purchase}`}
                  </small>
                </span>
                <span className="reserved-left">
                  <b>{number(customer.bought)}</b>{' '}
                  <small>cartons, {number(customer.tons)} tons</small>
                  {customer.left > 0 && <small className="customers-left">{number(customer.left)} left with us</small>}
                </span>
                <IconCom name="arrow" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default CustomersList

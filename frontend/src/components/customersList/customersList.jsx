import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../reservedList/reservedList.css'
import '../searchStock/searchStock.css'

// All the customers. The ones who still have cartons with us come first. Press one to open his page
function CustomersList({ tabs }) {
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

  // They come sorted by name, and each of the 2 parts keeps this order
  const word = text.trim().toLowerCase()
  const found = customers.filter((customer) => customer.name.toLowerCase().includes(word))
  const shown = [...found.filter((customer) => customer.left > 0), ...found.filter((customer) => customer.left === 0)]

  return (
    <div className="page">
      <header>
        <h1>Customers</h1>
      </header>
      <TabsCom tabs={tabs} />

      {customers.length > 0 && (
        <label className="search-field">
          <IconCom name="search" />
          <input type="search" value={text} placeholder="Write a name" aria-label="Write a name" autoComplete="off"
            onChange={(event) => setText(event.target.value)} />
        </label>
      )}

      <div className="box stock">
        {shown.length === 0 && (
          <p className="box-empty" role="status">
            {customers.length === 0
              ? 'No customer yet. Each customer comes here after the first sale.'
              : `No customer has "${text.trim()}" in the name. Try fewer letters.`}
          </p>
        )}
        <ul className="box-list">
          {shown.map((customer) => (
            <li key={customer.id}>
              <Link className="pickup-link search-place" to={'/sale/customers/' + customer.id}>
                <span className="pickup-letter">{customer.name[0]}</span>
                <span className="pickup-name">
                  <b>{customer.name}</b>
                  <small>{customer.phone ?? 'No phone'}</small>
                </span>
                <span className="reserved-left">
                  <b>{(customer.left || customer.bought).toLocaleString('en')}</b>
                  <small>{customer.left > 0 ? 'left with us' : 'bought'}</small>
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

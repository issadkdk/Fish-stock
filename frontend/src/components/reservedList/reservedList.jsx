import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import PickupForm from '../pickupForm/pickupForm'
import TabsCom from '../tabsCom/tabsCom'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import './reservedList.css'

const show = (element) => element?.scrollIntoView({ block: 'center' }) // an error is never out of the screen

// One reserved line. Press it to collect from it. The page of the customer uses it too
export function ReservedLine({ item, open, onOpen, onSaved, onRefused }) {
  return (
    <li className="reserved-item">
      <button className="pickup-link" aria-expanded={open} onClick={onOpen}>
        <span className="pickup-name">
          <b>{item.product}</b>
          <small>{item.vessel}, {item.kg} kg</small>
          <small>Sale #{item.sale}, {item.sold_on}</small>
          {item.days_left < 0 && <span className="expired">Expired</span>}
          {item.days_left >= 0 && item.days_left <= 90 && <span className="near">{item.days_left} days left</span>}
        </span>
        <span className="reserved-left">
          <b>{item.left.toLocaleString('en')}</b>
          <small>of {item.cartons.toLocaleString('en')}</small>
        </span>
        <IconCom name="arrow" />
      </button>
      {open && <PickupForm item={item} onSaved={onSaved} onRefused={onRefused} onClose={onOpen} />}
    </li>
  )
}

// What each customer bought and did not collect yet. Press a line to collect from it
function ReservedList({ tabs }) {
  const { state } = useLocation()
  const [customers, setCustomers] = useState(null)
  const [reads, setReads] = useState(0) // +1 = read the list again
  const [open, setOpen] = useState(state?.item) // the open line. The dashboard can choose it
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_reserved.php')
      .then((response) => response.json())
      .then((data) => (data.ok ? setCustomers(data.customers) : setError(data.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [reads])

  const handleOpen = (id) => {
    setOpen(open === id ? null : id)
    setMessage('')
  }

  const handleSaved = (customer, item) => {
    setOpen(null)
    setMessage(`Saved. ${customer.name} collected ${item.product}.`)
    setReads(reads + 1)
    window.scrollTo(0, 0)
  }

  if (!customers) return error ? <p className="message error" role="alert">{error}</p> : <LoadingCom />

  // The save was refused and the new list has no such line: another phone collected all of it
  const gone = reads > 0 && open && !customers.some((customer) => customer.items.some((item) => item.id === open))

  return (
    <div className="page">
      <header>
        <h1>Reserved</h1>
      </header>
      <TabsCom tabs={tabs} />

      {message && <p className="message" role="status">{message}</p>}
      {error && <p className="message error" role="alert">{error}</p>}
      {gone && <p className="message error" role="alert" ref={show}>Not saved. All the cartons of this line are already collected.</p>}
      {customers.length === 0 && (
        <div className="box">
          <p className="box-empty">No reserved cartons are waiting. A reserved sale stays here until the customer collects all of it.</p>
        </div>
      )}

      {customers.map((customer) => (
        <div className="box stock" key={customer.id}>
          <h2 className="reserved-name">
            <span className="pickup-letter">{customer.name[0]}</span>
            <Link className="pickup-name" to={'/sale/customers/' + customer.id}>{customer.name}<small>{customer.phone}</small></Link>
            <span>{customer.left.toLocaleString('en')}<small>to collect</small></span>
          </h2>
          <ul className="box-list">
            {customer.items.map((item) => (
              <ReservedLine key={item.id} item={item} open={open === item.id} onOpen={() => handleOpen(item.id)}
                onSaved={() => handleSaved(customer, item)} onRefused={() => setReads(reads + 1)} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

export default ReservedList

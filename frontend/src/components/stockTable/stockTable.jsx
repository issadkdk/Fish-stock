import { Fragment, useState } from 'react'
import IconCom from '../iconCom/iconCom'
import '../roomForm/roomForm.css'
import './stockTable.css'

// One line = all the cartons of one product group with one carton weight. Press it to see its lots.
// totals = [{ id: 'hm 25+ 20.00', product: 'HM 25+', kg: 20, in_rooms: 5000, cartons: 4120, tons: 82.4,
//             lots: [{ id: 1, product: 'HM 25+ (50-60)', vessel: 'Ocean Star', arrival: '2 Dec 2026',
//                      production: '10 Mar 2026', expiry: '10 Mar 2028', days_left: 442,
//                      in_rooms: 5000, cartons: 4120, tons: 82.4 }, ...] }, ...]
function StockTable({ totals }) {
  const [showAll, setShowAll] = useState(false)
  const [open, setOpen] = useState('') // the id of the open total
  const shown = showAll ? totals : totals.slice(0, 6)

  if (totals.length === 0) {
    return (
      <div className="box">
        <h2>Current stock</h2>
        <p className="box-empty">The stock is empty. It fills up after the first import.</p>
      </div>
    )
  }

  // black = 90 days or less, red = expired
  const label = (days) => {
    if (days < 0) return <span className="expired">Expired</span>
    if (days <= 90) return <span className="near">{days} days left</span>
  }

  // 2.55 tons = 2.6, the same as in the history
  const tons = (cartons, kg) => (Math.round((cartons * kg) / 100) / 10).toFixed(1)

  return (
    <div className="box">
      <div className="stock-title">
        <h2>Current stock</h2>
        <a className="button" href="/api/get_stock_pdf.php" target="_blank"><IconCom name="pdf" /> PDF</a>
      </div>
      <table className="stock">
        <thead>
          <tr>
            <th>Product</th>
            <th>In rooms</th>
            <th>To sell</th>
            <th>Tons to sell</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((total) => (
            <Fragment key={total.id}>
              <tr className="stock-total" onClick={() => setOpen(open === total.id ? '' : total.id)}>
                <td>
                  <button aria-expanded={open === total.id}>
                    <IconCom name="arrow" />
                    <span>
                      {total.product}
                      <small>{total.kg} kg</small>
                      {/* the first lot is the nearest to its expiry date */}
                      {label(total.lots[0].days_left)}
                    </span>
                  </button>
                </td>
                <td>{total.in_rooms.toLocaleString('en')}</td>
                <td>{total.cartons.toLocaleString('en')}</td>
                <td>{tons(total.cartons, total.kg)}</td>
              </tr>

              {open === total.id && total.lots.map((lot) => (
                <tr className="stock-lot" key={lot.id}>
                  <td>
                    {lot.vessel}
                    <small>{lot.product}</small>
                    <small className="stock-dates">
                      <span>Arrived {lot.arrival}</span>
                      <span>Made {lot.production}</span>
                      <span>Expires {lot.expiry}</span>
                    </small>
                    {label(lot.days_left)}
                  </td>
                  <td>{lot.in_rooms.toLocaleString('en')}</td>
                  <td>{lot.cartons.toLocaleString('en')}</td>
                  <td>{tons(lot.cartons, total.kg)}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>

      {totals.length > 6 && (
        <button className="stock-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show less' : `Show all ${totals.length}`}
        </button>
      )}
    </div>
  )
}

export default StockTable

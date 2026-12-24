import { useState } from 'react'
import './monthsChart.css'

// months = [{ name: 'Jul', imported: 5200, sold: 4100 }, ...]
function MonthsChart({ months }) {
  const [chosen, setChosen] = useState(months.length - 1) // the last month first
  const biggest = Math.max(...months.map((month) => Math.max(month.imported, month.sold)))

  if (biggest === 0) {
    return (
      <div className="box">
        <h2>Imported and sold</h2>
        <p className="box-empty">No imports or sales in the last 6 months.</p>
      </div>
    )
  }

  const month = months[chosen]

  return (
    <div className="box months">
      <h2>Imported and sold</h2>
      <p className="months-numbers">
        <span>{month.name}</span>
        <span className="months-imported">{month.imported.toLocaleString('en')} imported</span>
        <span className="months-sold">{month.sold.toLocaleString('en')} sold</span>
      </p>

      <div className="months-bars">
        {/* one white shape that slides to the chosen month */}
        <div className="months-chosen" style={{ transform: `translateX(${chosen * 100}%)` }} />

        {months.map((item, index) => (
          <button key={item.name}
            onClick={() => setChosen(index)} aria-pressed={index === chosen}
            aria-label={`${item.name}: ${item.imported} imported, ${item.sold} sold`}>
            {/* each month grows a little after the one before it */}
            <span className="bars">
              <i className="bar-imported"
                style={{ height: (item.imported / biggest) * 100 + '%', animationDelay: 0.7 + index * 0.1 + 's' }} />
              <i className="bar-sold"
                style={{ height: (item.sold / biggest) * 100 + '%', animationDelay: 0.8 + index * 0.1 + 's' }} />
            </span>
            {item.name}
          </button>
        ))}
      </div>
    </div>
  )
}

export default MonthsChart

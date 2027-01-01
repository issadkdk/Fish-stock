import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import StatCard from '../statCard/statCard'
import MonthsChart from '../monthsChart/monthsChart'
import RoomsList from '../roomsList/roomsList'
import StockTable from '../stockTable/stockTable'
import PickupsList from '../pickupsList/pickupsList'
import ArrivalsReport from '../arrivalsReport/arrivalsReport'
import './dashboardCom.css'

// Gets everything once from the database, then gives each component its part
function DashboardCom() {
  const [data, setData] = useState(null)
  const [alerts, setAlerts] = useState([]) // the oil reminders of the forklifts
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/get_forklifts.php?alerts=1')
      .then((response) => response.json())
      .then((result) => result.ok && setAlerts(result.alerts))
      .catch(() => {}) // the Dashboard works without them
    fetch('/api/get_dashboard.php')
      .then((response) => response.json())
      .then((result) => (result.ok ? setData(result) : setError(result.error)))
      .catch(() => setError('No connection. Try again.'))
  }, [])

  if (error) return <p className="message error" role="alert">{error}</p>
  if (!data) return <LoadingCom />

  const { stats } = data

  return (
    <div className="dashboard">
      <header>
        <div>
          <h1>Dashboard</h1>
          <p>{data.today}</p>
        </div>
        <Link className="dashboard-sale" to="/sale"><IconCom name="sale" /> New sale</Link>
        <Link to="/import"><IconCom name="import" /> New import</Link>
      </header>

      {alerts.map((item) => (
        <Link key={item.id} className={item.oil_late ? 'message error' : 'message warning'} to={'/forklifts/' + item.id}>
          <IconCom name="oil" /> <span>{item.name}: {item.oil_alert}</span> <IconCom name="arrow" />
        </Link>
      ))}

      <section className="dashboard-stats">
        <StatCard title="Cartons in stock" value={stats.cartons} note="Not counting reserved" icon="rooms" main />
        <StatCard title="Metric tons" value={stats.tons} note="Cartons × kg ÷ 1000" icon="weight" />
        <StatCard title="Reserved" value={stats.reserved} note="Sold, not collected yet" icon="bag" />
        <StatCard title="Near expiry" value={stats.near} note="Cartons, 90 days or less" icon="clock"
          alert={stats.expired > 0 && `${stats.expired} expired`} />
      </section>

      <section className="dashboard-row">
        <MonthsChart months={data.months} />
        <RoomsList rooms={data.rooms} />
      </section>

      <section className="dashboard-row">
        <StockTable totals={data.totals} />
        <PickupsList pickups={data.pickups} />
      </section>

      <ArrivalsReport />
    </div>
  )
}

export default DashboardCom

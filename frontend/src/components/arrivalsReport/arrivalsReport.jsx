import IconCom from '../iconCom/iconCom'
import '../roomForm/roomForm.css'
import './arrivalsReport.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC

// Choose a day: a new tab opens with the PDF of what arrived on it.
// The browser itself refuses an empty day, a wrong year, or a day after today
function ArrivalsReport() {
  return (
    <form className="box arrivals" action="/api/get_arrivals_pdf.php" target="_blank">
      <div>
        <h2>Daily arrivals</h2>
        <p>What came in on one day, without the opening stock.</p>
      </div>
      <label className="field">
        Arrival date
        <input type="date" name="date" defaultValue={today()} min="2000-01-01" max={today()} required />
      </label>
      <button className="button blue"><IconCom name="pdf" /> PDF</button>
    </form>
  )
}

export default ArrivalsReport

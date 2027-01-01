import IconCom from '../iconCom/iconCom'
import '../roomForm/roomForm.css'
import './dayReport.css'

const today = () => new Date().toISOString().slice(0, 10) // Ghana time = UTC

// Choose a day: a new tab opens with the PDF of this day, for one section only.
// path = the API file of the section, values = what it needs with the date, like { fuel: 'gas' } or { id: 5 }
function DayReport({ title, path, values }) {
  return (
    <form className="box day-report" action={path} target="_blank">
      <h2>{title}</h2>
      <div>
        <label className="field">
          Day
          <input type="date" name="date" defaultValue={today()} min="2000-01-01" max={today()} required />
        </label>
        {Object.entries(values).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        <button className="button blue"><IconCom name="pdf" /> Day PDF</button>
      </div>
    </form>
  )
}

export default DayReport

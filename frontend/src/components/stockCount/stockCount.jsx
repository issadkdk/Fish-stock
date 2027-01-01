import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import IconCom from '../iconCom/iconCom'
import LoadingCom from '../loadingCom/loadingCom'
import StatCard from '../statCard/statCard'
import '../roomCom/roomCom.css'
import '../roomForm/roomForm.css'
import '../stockTable/stockTable.css'
import '../importForm/importForm.css'
import '../palletsHistory/palletsHistory.css'
import '../sectionPicker/sectionPicker.css'
import './stockCount.css'

const show = (element) => element?.scrollIntoView({ block: 'center' }) // never out of the screen

// -5 becomes "5 fewer", 5 becomes "5 more"
const compare = (difference) =>
  difference === 0 ? 'Same' : `${Math.abs(difference).toLocaleString('en')} ${difference > 0 ? 'more' : 'fewer'}`

// A UUID for each save. If the same save arrives twice, the database keeps only the first one.
// crypto.randomUUID() does not exist on a phone over http
const makeId = () =>
  [4, 2, 2, 2, 6]
    .map((size) => [...crypto.getRandomValues(new Uint8Array(size))].map((n) => n.toString(16).padStart(2, '0')).join(''))
    .join('-')

// Send one save. A long count can last longer than the login
const post = async (name, body) => {
  const response = await fetch(`/api/${name}.php`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (response.status === 401) {
    return { error: 'You are logged out. Log in again in another tab, then press the button here again. Your numbers stay.' }
  }
  return response.json()
}

// Stock count of one room or of the whole store: we write what is really there, and the stock is fixed
function StockCount() {
  const { pathname, search, key, state } = useLocation()
  const navigate = useNavigate()
  const [lists, setLists] = useState(null) // the names of the rooms, and the last counts
  const [room, setRoom] = useState(() => new URLSearchParams(search).get('room') ?? '') // '' = the whole store
  const [requestId, setRequestId] = useState(makeId) // a new one after each save
  const [count, setCount] = useState(null) // the open count: { id, room, start, rooms, lots }
  const [lines, setLines] = useState([]) // [{ key, section: 4, lot: 1, system: 700, cartons: '' }, ...]
  const [again, setAgain] = useState([]) // the sections that changed: we count them again
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all(['rooms', 'counts'].map((name) => fetch(`/api/get_${name}.php`).then((response) => response.json())))
      .then(([first, second]) =>
        first.ok && second.ok ? setLists({ ...first, ...second }) : setError(first.error ?? second.error))
      .catch(() => setError('No connection. Try again.'))
  }, [key])

  // Open a count, then read what the system shows at this moment.
  // changed = sections to count again. What we wrote in the other sections stays
  const openCount = async (changed) => {
    const opened = await post('create_count', { request_id: requestId, room })
    if (opened.error) return setError(opened.error)
    const data = await fetch('/api/get_counts.php?id=' + opened.id).then((response) => response.json())
    if (data.error) return setError(data.error)

    const kept = lines.filter((line) => !changed.includes(line.section))
    const fresh = data.lines
      .filter((line) => !kept.some((old) => old.section === line.section))
      .map((line) => ({ ...line, key: `${line.section}-${line.lot}`, system: line.cartons, cartons: '' }))
    setCount(data)
    setLines([...kept, ...fresh])
    setAgain(changed)
    setRequestId(makeId())
  }

  const handleStart = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      await openCount([])
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  const written = lines.filter((line) => line.cartons !== '')
  const different = written.filter((line) => Number(line.cartons) !== line.system)

  const handleSave = async (event) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const data = await post('create_count_lines', { request_id: requestId, count: count.id, lines })
      if (data.ok) {
        const message = different.length === 0
          ? 'Count saved. Everything is as in the system.'
          : `Count saved. ${different.length} of ${lines.length} numbers fixed.`
        setCount(null)
        setLines([])
        setRequestId(makeId())
        navigate(pathname, { replace: true, state: { message } })
        window.scrollTo(0, 0)
      } else if (data.changed) await openCount(data.changed) // nothing is saved: these sections again
      else setError(data.error)
    } catch {
      setError('No connection. Try again.')
    }
    setSaving(false)
  }

  const change = (line, news) => {
    setLines(lines.map((item) => (item === line ? { ...line, ...news } : item)))
    setError('')
  }

  // A product that is there, and the system does not show it in this section
  const handleFound = (section) =>
    setLines([...lines, { key: makeId(), section, lot: '', system: 0, cartons: '', found: true }])

  const message = error && <p className="message error" role="alert" ref={show}>{error}</p>
  if (!lists) return message || <LoadingCom />

  // 1. Choose what to count
  if (!count) {
    return (
      <div className="page">
        <header>
          <h1>Stock count</h1>
        </header>
        {state?.message && <p className="message" role="status">{state.message}</p>}

        {lists.rooms.length === 0 ? (
          <div className="box">
            <p className="box-empty">There is no room to count yet.</p>
            <Link className="button blue" to="/rooms/new"><IconCom name="plus" /> Add room</Link>
          </div>
        ) : (
          <form className="box count-start" onSubmit={handleStart}>
            <label className="field">
              What do you count?
              <select value={room} onChange={(event) => setRoom(event.target.value)}>
                <option value="">The whole store</option>
                {lists.rooms.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <p>
              Write what is really in each section, then save. Until you save, no cartons should come in,
              leave or move: a section that changes must be counted again.
            </p>
            {message}
            <button className="button blue" disabled={saving}>
              <IconCom name="count" /> {saving ? 'Starting...' : 'Start counting'}
            </button>
          </form>
        )}

        <div className="box">
          <h2>Last counts</h2>
          {lists.counts.length === 0 && <p className="box-empty">No count is saved yet. Your first one will be here.</p>}
          {lists.counts.length > 0 && (
            <table className="stock">
              <thead>
                <tr>
                  <th>Counted</th>
                  <th>Numbers</th>
                  <th>Fixed</th>
                  <th>PDF</th>
                </tr>
              </thead>
              <tbody>
                {lists.counts.map((item) => (
                  <tr key={item.id}>
                    <td>{item.room ?? 'The whole store'}<small>{item.date}</small></td>
                    <td>{item.counted}</td>
                    <td>
                      {item.fixed}
                      {item.fixed > 0 && <small>{compare(item.difference)}</small>}
                    </td>
                    <td>
                      <a className="round-button line-pdf" href={'/api/get_count_pdf.php?id=' + item.id} target="_blank"
                        aria-label={`PDF of the count, ${item.room ?? 'The whole store'}, ${item.date}`}>
                        <IconCom name="pdf" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    )
  }

  // 2. Write the numbers
  const lotOf = new Map(count.lots.map((lot) => [lot.id, lot]))
  const inWords = (lot) => `${lot.vessel}, ${lot.kg} kg, expires ${lot.expiry}`
  const linesOf = (section) => lines.filter((line) => line.section === section.id)

  return (
    <form className="page with-total" onSubmit={handleSave}>
      <header>
        <div>
          <h1>Stock count</h1>
          <p>{count.room ?? 'The whole store'}, started at {count.start}</p>
        </div>
      </header>

      <div className="form-parts">
        {count.rooms.map((item) => {
          const full = item.sections.filter((section) => linesOf(section).length > 0 || again.includes(section.id))
          const empty = item.sections.filter((section) => !full.includes(section))
          return (
            <div className="box" key={item.id}>
              <h2>{item.name}</h2>

              {full.map((section) => (
                <section className="count-section" key={section.id}>
                  <h3>Section {section.code}</h3>
                  {again.includes(section.id) && (
                    <p className="message warning" role="alert" ref={section.id === again[0] ? show : null}>
                      Nothing is saved yet. This section changed after you started: count it again, then save.
                    </p>
                  )}

                  {linesOf(section).map((line) => {
                    const lot = lotOf.get(line.lot)
                    const difference = line.cartons - line.system
                    return (
                      <div className={line.found ? 'count-line found' : 'count-line'} key={line.key}>
                        {line.found ? (
                          <label className="field" ref={show}>
                            Product you found
                            <select value={line.lot} onChange={(event) => change(line, { lot: Number(event.target.value) || '' })} required>
                              <option value="">Choose</option>
                              {count.lots
                                .filter((other) => other === lot || !linesOf(section).some((old) => old.lot === other.id))
                                .map((other) => <option key={other.id} value={other.id}>{other.product}, {inWords(other)}</option>)}
                            </select>
                          </label>
                        ) : (
                          <p>
                            {lot.product}
                            <small>{inWords(lot)}</small>
                            <span>{line.system.toLocaleString('en')} in the system</span>
                          </p>
                        )}

                        <label className="field">
                          {line.cartons === '' && 'You counted'}
                          {line.cartons !== '' && difference === 0 && <span className="picker-done"><IconCom name="check" /> Same</span>}
                          {line.cartons !== '' && difference !== 0 && <span className="picker-left">{compare(difference)}</span>}
                          <input type="number" min={line.found ? 1 : 0} max="1000000" step="1" inputMode="numeric" required
                            aria-label={`You counted, ${lot?.product ?? 'new product'}, section ${section.code}`}
                            value={line.cartons} onChange={(event) => change(line, { cartons: event.target.value })} />
                        </label>

                        {line.found && (
                          <button type="button" className="round-button" aria-label="Remove this product"
                            onClick={() => setLines(lines.filter((old) => old !== line))}>
                            <IconCom name="close" />
                          </button>
                        )}
                      </div>
                    )
                  })}

                  <button type="button" className="button" onClick={() => handleFound(section.id)}>
                    <IconCom name="plus" /> Another product is here
                  </button>
                </section>
              ))}

              {empty.length > 0 && (
                <section className="count-section">
                  <h3>Empty sections</h3>
                  <p>Press one if you find cartons in it.</p>
                  <div className="form-buttons">
                    {empty.map((section) => (
                      <button type="button" className="button" key={section.id} onClick={() => handleFound(section.id)}>
                        {section.code}
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )
        })}
      </div>

      <aside className="form-total">
        <StatCard title="Counted" value={written.length} icon="count" main
          note={`of ${lines.length}, ${different.length} ${different.length === 1 ? 'is' : 'are'} different`} />
        {message}
        <button className="button blue" disabled={saving || lines.length === 0}>{saving ? 'Saving...' : 'Save count'}</button>
        {written.length === 0 && (
          <button type="button" className="button" onClick={() => setCount(null)} disabled={saving}>Back</button>
        )}
      </aside>
    </form>
  )
}

export default StockCount

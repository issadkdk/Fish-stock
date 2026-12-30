import IconCom from '../iconCom/iconCom'
import SectionPicker from '../sectionPicker/sectionPicker'
import './importLine.css'

const weights = ['20', '27', '30']

// One product of the import: what it is, how many cartons, and where they go.
// line = { product: 'HM 25+ (50-60)', group: '', kg: '20', other: false, cartons: '620', places: [...] }
// products = the products we have: [{ id: 1, code: 'HM 25+ (50-60)', species: 'HM 25+' }, ...]
// production, expiry = the dates of the import, the same for all its lines
function ImportLine({ line, number, products, production, expiry, onChange, onRemove }) {
  const change = (news) => onChange({ ...line, ...news })

  const code = line.product.trim().toLowerCase()
  const known = products.find((product) => product.code.toLowerCase() === code)
  const tons = (line.cartons * line.kg) / 1000

  // One section only: all the cartons go there, so nobody writes the number twice
  const handleCartons = (cartons) =>
    change({ cartons, places: line.places.length === 1 ? [{ ...line.places[0], cartons }] : line.places })

  const chosen = line.other ? weights.length : weights.indexOf(line.kg)

  return (
    <div className="box import-line">
      <h2>
        Line {number}
        {onRemove && (
          <button type="button" className="round-button" onClick={onRemove} aria-label={'Remove line ' + number}>
            <IconCom name="close" />
          </button>
        )}
      </h2>

      <div className="import-row">
        <label className="field">
          Product
          <input list="products" value={line.product} onChange={(event) => change({ product: event.target.value })}
            placeholder="HM 25+ (50-60)" maxLength="50" required />
          {known && <small>Group: {known.species || known.code}</small>}
        </label>

        {code && !known && (
          <label className="field">
            Group
            <input list="groups" value={line.group} onChange={(event) => change({ group: event.target.value })}
              placeholder="HM 25+" maxLength="100" />
            <small>New product. The dashboard adds up all the products of one group.</small>
          </label>
        )}
      </div>

      <div className="import-row">
        <fieldset className="choice" style={{ '--count': 4, '--chosen': chosen }}>
          <legend>Weight of one carton</legend>
          {weights.map((kg) => (
            <label key={kg}>
              <input type="radio" name={'kg' + line.key} checked={!line.other && line.kg === kg}
                onChange={() => change({ kg, other: false })} />
              {kg} kg
            </label>
          ))}
          <label>
            <input type="radio" name={'kg' + line.key} checked={line.other} onChange={() => change({ kg: '', other: true })} />
            Other
          </label>
        </fieldset>

        {line.other && (
          <label className="field small-field">
            Kg
            <input type="number" min="0.01" max="9999.99" step="0.01" inputMode="decimal" value={line.kg}
              onChange={(event) => change({ kg: event.target.value })} required />
          </label>
        )}

        <label className="field small-field">
          Cartons
          <input type="number" min="1" max="1000000" step="1" inputMode="numeric" value={line.cartons}
            onChange={(event) => handleCartons(event.target.value)} required />
        </label>

        <p className="import-tons">
          <b>{tons.toLocaleString('en', { maximumFractionDigits: 2 })}</b> tons
        </p>
      </div>

      <SectionPicker places={line.places} total={line.cartons} goods={{ product: line.product, production, expiry }}
        onChange={(places) => change({ places })} />
    </div>
  )
}

export default ImportLine

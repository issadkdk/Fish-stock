import { useState } from 'react'
import IconCom from '../iconCom/iconCom'
import { CancelMovement } from '../palletsHistory/palletsHistory'
import '../roomForm/roomForm.css'
import '../importForm/importForm.css'
import './brokenList.css'

const photoOf = (item) => '/api/get_image.php?name=pallet&id=' + item.id

// The photo opens over the page. The browser does the rest: Escape closes it, and the page behind it waits
const showBig = (dialog) => {
  if (dialog && !dialog.open) dialog.showModal()
}

// The photos of the broken pallets, the newest first. A press opens one big
// pallets = from get_pallets.php, 200 at most. total = how many there are really
// onCancelled = read the numbers again
function BrokenList({ pallets, total, onCancelled }) {
  const [bigId, setBigId] = useState(0) // the big photo. 0 = closed
  const big = pallets.find((item) => item.id === bigId)

  const handleCancelled = () => {
    setBigId(0)
    onCancelled()
  }

  return (
    <div className="box">
      <h2>Broken pallets</h2>
      {pallets.length === 0 && <p className="box-empty">No broken pallets in this time.</p>}

      <ul className="broken-cards">
        {pallets.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => setBigId(item.id)}>
              <img src={photoOf(item)} alt="" loading="lazy" />
              <b>{item.name}</b>
              <span>{item.note}</span>
              <small>{item.date}</small>
            </button>
            <a className="round-button line-pdf" href={'/api/get_broken_pallet_pdf.php?id=' + item.id} target="_blank"
              aria-label={`PDF of ${item.name}, Broken, ${item.date}`}>
              <IconCom name="pdf" />
            </a>
          </li>
        ))}
      </ul>

      {total > pallets.length && (
        <p className="box-empty">These are the newest {pallets.length.toLocaleString('en')} of {total.toLocaleString('en')}.</p>
      )}

      {/* a press on the dark part around it closes it too */}
      {big && (
        <dialog className="broken-big" ref={showBig} aria-label={big.name} onClose={() => setBigId(0)}
          onClick={(event) => event.target === event.currentTarget && event.target.close()}>
          {/* this kind of form only closes its dialog */}
          <form method="dialog">
            <button aria-label="Close"><IconCom name="close" /></button>
          </form>
          <div>
            <img src={photoOf(big)} alt="The broken pallet" />
            <div className="broken-words">
              <h2>{big.name}</h2>
              <small>{big.date}</small>
              <p>{big.note}</p>
              <div className="form-buttons">
                <a className="button" href={'/api/get_broken_pallet_pdf.php?id=' + big.id} target="_blank"><IconCom name="pdf" /> PDF</a>
                <CancelMovement id={big.id} text="Cancel this report" onCancelled={handleCancelled} />
              </div>
            </div>
          </div>
        </dialog>
      )}
    </div>
  )
}

export default BrokenList

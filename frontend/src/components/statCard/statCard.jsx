import IconCom from '../iconCom/iconCom'
import './statCard.css'

const digits = '0\n1\n2\n3\n4\n5\n6\n7\n8\n9' // all the digits, one under the other

function StatCard({ title, value, note, icon, main, alert }) {
  const text = value.toLocaleString('en') // 14545 becomes "14,545"

  return (
    <div className={main ? 'box stat stat-main' : 'box stat'}>
      <h2>{title}</h2>
      <span className="stat-icon"><IconCom name={icon} /></span>

      {/* each digit is a small window, and the list of digits rolls behind it until it stops at ours */}
      <strong role="img" aria-label={text}>
        {[...text].map((letter, index) => (letter >= '0' && letter <= '9' ? (
          <span key={index} className="stat-digit">
            <span style={{ '--digit': letter, animationDelay: index * 0.1 + 0.3 + 's' }}>{digits}</span>
          </span>
        ) : letter))}
      </strong>

      <p>{note}</p>
      {alert && <p className="stat-alert">{alert}</p>}
    </div>
  )
}

export default StatCard

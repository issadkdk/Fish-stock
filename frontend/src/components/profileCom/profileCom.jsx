import { useState } from 'react'
import { useNavigate } from 'react-router'
import IconCom from '../iconCom/iconCom'
import './profileCom.css'

function ProfileCom({ user }) {
  const [showMenu, setShowMenu] = useState(false)
  const [hasPicture, setHasPicture] = useState(true)
  const navigate = useNavigate()

  const handleLogout = async () => {
    await fetch('/api/logout.php', { method: 'POST' })
    navigate('/')
  }

  return (
    <div className="profile">
      {showMenu && (
        <div className="profile-menu">
          <strong>{user.username}</strong>
          <span>Admin</span>
          <button onClick={handleLogout}>
            <IconCom name="logout" /> Log out
          </button>
        </div>
      )}

      <button className="profile-button" onClick={() => setShowMenu(!showMenu)}
        aria-label="Profile" aria-expanded={showMenu}>
        {hasPicture ? (
          <img src="/api/get_image.php?name=profile" alt="" onError={() => setHasPicture(false)} />
        ) : (
          <span className="profile-letter">{user.username[0].toUpperCase()}</span>
        )}
        <span className="sidebar-text">{user.username}</span>
      </button>
    </div>
  )
}

export default ProfileCom

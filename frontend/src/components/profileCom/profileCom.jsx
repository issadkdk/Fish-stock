import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import IconCom from '../iconCom/iconCom'
import './profileCom.css'

function ProfileCom({ user }) {
  const [showMenu, setShowMenu] = useState(false)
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
          <Link to="/settings" onClick={() => setShowMenu(false)}>
            <IconCom name="settings" /> Settings
          </Link>
          <a href="/api/get_backup.php" download onClick={() => setShowMenu(false)}>
            <IconCom name="download" /> Backup
          </a>
          <button onClick={handleLogout}>
            <IconCom name="logout" /> Log out
          </button>
        </div>
      )}

      <button className="profile-button" onClick={() => setShowMenu(!showMenu)}
        aria-label="Profile" aria-expanded={showMenu}>
        {user.photo ? (
          <img src={'/api/get_image.php?name=profile&v=' + user.photo} alt="" />
        ) : (
          <span className="profile-letter">{user.username[0].toUpperCase()}</span>
        )}
        <span className="sidebar-text">{user.username}</span>
      </button>
    </div>
  )
}

export default ProfileCom

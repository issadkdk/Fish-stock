import { useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import LoadingCom from '../loadingCom/loadingCom'

function ProtectedRoute({ children }) {
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    fetch('/api/auth-check.php')
      .then((response) => setStatus(response.ok ? 'in' : 'out'))
      .catch(() => setStatus('error'))
  }, [])

  if (status === 'loading') return <LoadingCom />
  if (status === 'error') return <p>No connection. Try again.</p>
  if (status === 'out') return <Navigate to="/" replace />
  return children
}

export default ProtectedRoute

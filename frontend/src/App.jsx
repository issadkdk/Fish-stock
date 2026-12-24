import { BrowserRouter, Routes, Route } from 'react-router'
import ProtectedRoute from './components/ProtectedRoute/ProtectedRoute'
import LoginPage from './pages/LoginPage'
import HomePage from './pages/HomePage'
import DashboardCom from './components/dashboardCom/dashboardCom'
import SoonCom from './components/soonCom/soonCom'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LoginPage />} />

        {/* HomePage stays, and the section inside it changes */}
        <Route element={<ProtectedRoute><HomePage /></ProtectedRoute>}>
          <Route path="/home" element={<DashboardCom />} />
          <Route path="*" element={<SoonCom />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App

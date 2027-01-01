import { BrowserRouter, Routes, Route, Navigate } from 'react-router'
import ProtectedRoute from './components/ProtectedRoute/ProtectedRoute'
import LoginPage from './pages/LoginPage'
import HomePage from './pages/HomePage'
import DashboardCom from './components/dashboardCom/dashboardCom'
import RoomCom from './components/roomCom/roomCom'
import RoomForm from './components/roomForm/roomForm'
import ArchivedRooms from './components/archivedRooms/archivedRooms'
import ImportForm from './components/importForm/importForm'
import SaleForm from './components/saleForm/saleForm'
import ReservedList from './components/reservedList/reservedList'
import CustomersList from './components/customersList/customersList'
import CustomerCom from './components/customerCom/customerCom'
import StockCount from './components/stockCount/stockCount'
import SearchStock from './components/searchStock/searchStock'
import ShipmentsHistory from './components/shipmentsHistory/shipmentsHistory'
import SalesHistory from './components/salesHistory/salesHistory'
import MovementsHistory from './components/movementsHistory/movementsHistory'
import StockOnDate from './components/stockOnDate/stockOnDate'
import DaysHistory from './components/daysHistory/daysHistory'
import StockCheck from './components/stockCheck/stockCheck'
import SettingsCom from './components/settingsCom/settingsCom'
import PalletsCom from './components/palletsCom/palletsCom'
import ForkliftsList from './components/forkliftsList/forkliftsList'
import ForkliftCom from './components/forkliftCom/forkliftCom'

const saleTabs = [
  { to: '/sale', text: 'New sale' },
  { to: '/sale/reserved', text: 'Reserved' },
]
const forkliftTabs = [
  { to: '/forklifts', text: 'Diesel' },
  { to: '/forklifts/gas', text: 'Gas' },
]
const historyTabs = [
  { to: '/history', text: 'Imports' },
  { to: '/history/sales', text: 'Sales' },
  { to: '/history/changes', text: 'Changes' },
  { to: '/history/date', text: 'Stock on a date' },
  { to: '/history/days', text: 'Days' },
  { to: '/history/check', text: 'Check' },
]

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LoginPage />} />

        {/* HomePage stays, and the section inside it changes */}
        <Route element={<ProtectedRoute><HomePage /></ProtectedRoute>}>
          <Route path="/home" element={<DashboardCom />} />
          <Route path="/search" element={<SearchStock />} />
          <Route path="/rooms/new" element={<RoomForm />} />
          <Route path="/rooms/archived" element={<ArchivedRooms />} />
          <Route path="/rooms/count" element={<StockCount />} />
          <Route path="/rooms/:id" element={<RoomCom />} />
          <Route path="/pallets" element={<PalletsCom />} />
          <Route path="/forklifts" element={<ForkliftsList fuel="diesel" tabs={forkliftTabs} />} />
          <Route path="/forklifts/gas" element={<ForkliftsList fuel="gas" tabs={forkliftTabs} />} />
          <Route path="/forklifts/:id" element={<ForkliftCom />} />
          <Route path="/import" element={<ImportForm />} />
          <Route path="/sale" element={<SaleForm tabs={saleTabs} />} />
          <Route path="/sale/reserved" element={<ReservedList tabs={saleTabs} />} />
          <Route path="/customers" element={<CustomersList />} />
          <Route path="/customers/:id" element={<CustomerCom />} />
          <Route path="/history" element={<ShipmentsHistory tabs={historyTabs} />} />
          <Route path="/history/sales" element={<SalesHistory tabs={historyTabs} />} />
          <Route path="/history/changes" element={<MovementsHistory tabs={historyTabs} />} />
          <Route path="/history/date" element={<StockOnDate tabs={historyTabs} />} />
          <Route path="/history/days" element={<DaysHistory tabs={historyTabs} />} />
          <Route path="/history/check" element={<StockCheck tabs={historyTabs} />} />
          <Route path="/settings" element={<SettingsCom />} />
          <Route path="*" element={<Navigate to="/home" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App

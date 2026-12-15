import { useState } from 'react'
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import Topbar from './components/Topbar'
import Dashboard from './pages/Dashboard'
import StockAnomalies from './pages/StockAnomalies'
import BatchExpiry from './pages/BatchExpiry'
import Notifications from './pages/Notifications'
import ProfitAnalytics from './pages/ProfitAnalytics'
import AuthPage from './pages/AuthPage'
import Operations from './pages/Operations'

const titles = { '/inventory':'Inventory management', '/suppliers':'Supplier management', '/orders':'Order management', '/purchases':'Purchase orders', '/low-stock':'Low-stock management', '/forecast':'Sales forecasting', '/': 'Overview', '/anomalies': 'Stock anomalies', '/batches': 'Batch & expiry', '/notifications': 'Notifications', '/analytics': 'Profit & loss' }

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('stockflow-demo-user')) } catch { return null }
  })
  const location = useLocation()
  const navigate = useNavigate()

  function logout() {
    localStorage.removeItem('stockflow-demo-user')
    setUser(null)
    navigate('/login')
  }

  return <Routes>
    <Route path="/login" element={user ? <Navigate to="/" replace/> : <AuthPage mode="login" onAuthenticated={setUser}/>}/>
    <Route path="/signup" element={user ? <Navigate to="/" replace/> : <AuthPage mode="signup" onAuthenticated={setUser}/>}/>
    <Route path="/*" element={user ? (
      <div className="app-shell">
        <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user} onLogout={logout}/>
        <main className="main-area">
          <Topbar onMenu={() => setMenuOpen(true)}/>
          <div className="mobile-page-label">{titles[location.pathname] || 'StockFlow'}</div>
          <Routes>
            <Route path="/" element={<Dashboard/>}/>
            <Route path="/anomalies" element={<StockAnomalies/>}/>
            <Route path="/batches" element={<BatchExpiry/>}/>
            <Route path="/notifications" element={<Notifications/>}/>
            <Route path="/analytics" element={<ProfitAnalytics/>}/>
            <Route path="/inventory" element={<Operations type="inventory"/>}/>
            <Route path="/suppliers" element={<Operations type="suppliers"/>}/>
            <Route path="/orders" element={<Operations type="orders"/>}/>
            <Route path="/purchases" element={<Operations type="purchases"/>}/>
            <Route path="/low-stock" element={<Operations type="lowstock"/>}/>
            <Route path="/forecast" element={<Operations type="forecast"/>}/>
            <Route path="*" element={<Navigate to="/" replace/>}/>
          </Routes>
          <footer className="app-footer"><span>© 2026 StockFlow. Built for smarter operations.</span><span>Inventory intelligence, made simple.</span></footer>
        </main>
      </div>
    ) : <Navigate to="/login" replace/>}/>
  </Routes>
}

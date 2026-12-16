import { useCallback, useEffect, useState } from 'react'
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
import { api } from './api'

const titles = { '/inventory':'Inventory management', '/suppliers':'Supplier management', '/orders':'Order management', '/purchases':'Purchase orders', '/low-stock':'Low-stock management', '/forecast':'Sales forecasting', '/': 'Overview', '/anomalies': 'Stock anomalies', '/batches': 'Batch & expiry', '/notifications': 'Notifications', '/analytics': 'Profit & loss' }

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [badges, setBadges] = useState({ anomalies: 0, batches: 0, notifications: 0, lowStock: 0 })
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('stockflow-demo-user')) } catch { return null }
  })
  const location = useLocation()
  const navigate = useNavigate()

  const refreshBadges = useCallback(async () => {
    if (!user) return
    try {
      const { data } = await api.get('/dashboard/summary')
      setBadges({
        anomalies: data.anomalyBadgeCount || 0,
        batches: data.expiringBatchesCount || 0,
        notifications: data.unreadNotificationsCount || 0,
        lowStock: data.lowStockCount || 0,
      })
    } catch {
      // ignore transient errors
    }
  }, [user])

  useEffect(() => {
    refreshBadges()
  }, [refreshBadges, location.pathname])

  function logout() {
    localStorage.removeItem('stockflow-demo-user')
    localStorage.removeItem('stockflow-token')
    setUser(null)
    navigate('/login')
  }

  return <Routes>
    <Route path="/login" element={user ? <Navigate to="/" replace/> : <AuthPage mode="login" onAuthenticated={setUser}/>}/>
    <Route path="/signup" element={user ? <Navigate to="/" replace/> : <AuthPage mode="signup" onAuthenticated={setUser}/>}/>
    <Route path="/*" element={user ? (
      <div className="app-shell">
        <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} user={user} onLogout={logout} badges={badges}/>
        <main className="main-area">
          <Topbar onMenu={() => setMenuOpen(true)} pageTitle={titles[location.pathname] || 'Overview'} unreadCount={badges.notifications}/>
          <div className="mobile-page-label">{titles[location.pathname] || 'StockFlow'}</div>
          <Routes>
            <Route path="/" element={<Dashboard user={user}/>}/>
            <Route path="/anomalies" element={<StockAnomalies onDataChange={refreshBadges}/>}/>
            <Route path="/batches" element={<BatchExpiry onDataChange={refreshBadges}/>}/>
            <Route path="/notifications" element={<Notifications onDataChange={refreshBadges}/>}/>
            <Route path="/analytics" element={<ProfitAnalytics/>}/>
            <Route path="/inventory" element={<Operations type="inventory" onDataChange={refreshBadges}/>}/>
            <Route path="/suppliers" element={<Operations type="suppliers" onDataChange={refreshBadges}/>}/>
            <Route path="/orders" element={<Operations type="orders" onDataChange={refreshBadges}/>}/>
            <Route path="/purchases" element={<Operations type="purchases" onDataChange={refreshBadges}/>}/>
            <Route path="/low-stock" element={<Operations type="lowstock" onDataChange={refreshBadges}/>}/>
            <Route path="/forecast" element={<Operations type="forecast" onDataChange={refreshBadges}/>}/>
            <Route path="*" element={<Navigate to="/" replace/>}/>
          </Routes>
          <footer className="app-footer"><span>© 2026 StockFlow. Built for smarter operations.</span><span>Inventory intelligence, made simple.</span></footer>
        </main>
      </div>
    ) : <Navigate to="/login" replace/>}/>
  </Routes>
}

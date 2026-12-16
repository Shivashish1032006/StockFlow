import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, ArrowRight, Package, IndianRupee, AlertTriangle, CalendarClock, Download, Plus, TrendingUp, Clock3, CircleAlert } from 'lucide-react'
import { Line } from 'react-chartjs-2'
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend } from 'chart.js'
import StatCard from '../../components/StatCard'
import SectionTitle from '../../components/SectionTitle'
import StatusBadge from '../../components/StatusBadge'
import { api } from '../../api'
import { stockMovements as fallbackMovements } from '../../data'
ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend)

const chartData = {
  labels: ['Oct 22', 'Oct 27', 'Nov 01', 'Nov 06', 'Nov 11', 'Nov 16', 'Nov 21'],
  datasets: [
    { label: 'Revenue', data: [42, 48, 45, 62, 57, 73, 81], borderColor: '#2f7054', backgroundColor: 'rgba(47,112,84,.10)', fill: true, tension: .38, pointRadius: 3, pointBackgroundColor: '#2f7054', borderWidth: 2.5 },
    { label: 'Cost', data: [27, 31, 29, 39, 36, 45, 49], borderColor: '#c6a36b', backgroundColor: 'transparent', tension: .38, pointRadius: 0, borderWidth: 2, borderDash: [5, 5] }
  ]
}
const options = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', align: 'start', labels: { usePointStyle: true, boxWidth: 7, padding: 18, color: '#7b877e', font: { family: 'DM Sans', size: 11 } } }, tooltip: { backgroundColor: '#203b2e', padding: 11, cornerRadius: 9 } }, scales: { x: { grid: { display: false }, ticks: { color: '#98a198', font: { size: 10 } }, border: { display: false } }, y: { grid: { color: '#edf0eb' }, ticks: { color: '#98a198', font: { size: 10 }, callback: v => `₹${v}k` }, border: { display: false } } } }

const formatCompactINR = (val) => {
  const n = Number(val || 0)
  if (n >= 100000) return `₹${(n / 100000).toFixed(2)}L`
  return `₹${n.toLocaleString('en-IN')}`
}

export default function Dashboard({ user }) {
  const navigate = useNavigate()
  const [summary, setSummary] = useState(null)

  useEffect(() => {
    api.get('/dashboard/summary').then((r) => setSummary(r.data)).catch(() => {})
  }, [])

  const recent = summary?.recentMovements || fallbackMovements.slice(0, 3)
  const priorityAlerts = summary?.priorityAlerts || []

  function exportReport() {
    const rows = [
      ['Metric', 'Value'],
      ['Total Inventory Value', summary?.totalInventoryValue ?? 0],
      ['Active Products', summary?.activeProducts ?? 0],
      ['Stock Alerts', summary?.criticalAlerts ?? 0],
      ['Expiring Batches', summary?.expiringBatchesCount ?? 0],
      ['Total Revenue', summary?.totalRevenue ?? 0],
      ['Gross Profit', summary?.grossProfit ?? 0],
    ]
    const csv = rows.map((r) => r.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'stockflow-overview.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return <div className="page-content">
    <SectionTitle eyebrow={new Date().toLocaleDateString('en-US', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase()} title={`Good morning, ${user?.name?.split(' ')[0] || 'Admin'}`} description="Here's what's happening across your inventory today." action={<div className="title-actions"><button className="btn btn-outline" onClick={exportReport}><Download size={15}/> Export report</button><button className="btn btn-primary" onClick={()=>navigate('/inventory')}><Plus size={16}/> Add product</button></div>}/>
    <div className="stats-grid">
      <StatCard label="Total inventory value" value={summary ? formatCompactINR(summary.totalInventoryValue) : '₹2.61L'} change="+8.2%" note="live stock valuation" icon={IndianRupee}/>
      <StatCard label="Active products" value={summary ? String(summary.activeProducts) : '6'} change={`${summary?.lowStockCount ?? 2} low`} note="in catalog" icon={Package} tone="sage"/>
      <StatCard label="Stock alerts" value={summary ? String(summary.criticalAlerts).padStart(2, '0') : '03'} change={`${summary?.lowStockCount ?? 2} low stock`} note="needs attention" icon={AlertTriangle} tone="amber"/>
      <StatCard label="Expiring batches" value={summary ? String(summary.expiringBatchesCount).padStart(2, '0') : '02'} change="Next 30 days" note="FEFO monitored" icon={CalendarClock} tone="rose"/>
    </div>
    <div className="dashboard-grid">
      <section className="panel revenue-panel">
        <div className="panel-heading"><div><div className="eyebrow">FINANCIAL OVERVIEW</div><h2>Revenue & cost trend</h2><p>Sales performance over the last 30 days</p></div><button className="small-select" type="button" onClick={()=>navigate('/analytics')}>View P&L <span>→</span></button></div>
        <div className="chart-summary"><div><span className="muted-label">Total revenue</span><strong>{summary ? `₹${Number(summary.totalRevenue).toLocaleString('en-IN')}` : '₹3,91,340'}</strong><span className="positive"><TrendingUp size={13}/> 12.8%</span></div><div><span className="muted-label">Gross profit</span><strong>{summary ? `₹${Number(summary.grossProfit).toLocaleString('en-IN')}` : '₹1,45,350'}</strong><span className="positive"><TrendingUp size={13}/> 9.4%</span></div></div>
        <div className="chart-wrap"><Line data={chartData} options={options}/></div>
      </section>
      <section className="panel attention-panel">
        <div className="panel-heading"><div><div className="eyebrow">NEEDS YOUR ATTENTION</div><h2>Priority alerts</h2><p>Items that may need action</p></div><span className="alert-count">{summary?.unreadNotificationsCount ?? 3}</span></div>
        <div className="attention-list">
          {priorityAlerts.length ? priorityAlerts.slice(0, 3).map((a) => (
            <div className="attention-item" key={a._id} onClick={()=>navigate('/notifications')} style={{cursor:'pointer'}}>
              <div className={`attention-icon ${a.type === 'anomaly' || a.type === 'low-stock' ? 'red' : 'amber'}`}>
                {a.type === 'anomaly' || a.type === 'low-stock' ? <CircleAlert size={17}/> : a.type === 'expiry' ? <CalendarClock size={17}/> : <Clock3 size={17}/>}
              </div>
              <div><strong>{a.title}</strong><p>{a.message}</p><small>{a.time}</small></div>
              <ArrowRight size={15}/>
            </div>
          )) : (
            <div className="attention-item"><div className="attention-icon amber"><Clock3 size={17}/></div><div><strong>All clear</strong><p>No unread priority alerts right now.</p><small>Up to date</small></div><ArrowRight size={15}/></div>
          )}
          <div className="attention-footer" onClick={()=>navigate('/notifications')} style={{cursor:'pointer'}}>View all notifications <ArrowUpRight size={14}/></div>
        </div>
      </section>
    </div>
    <section className="panel table-panel">
      <div className="panel-heading"><div><div className="eyebrow">INVENTORY MONITOR</div><h2>Recent stock movements</h2><p>Latest activity recorded in your inventory</p></div><button className="text-action" onClick={()=>navigate('/anomalies')}>View all movements <ArrowUpRight size={14}/></button></div>
      <div className="table-scroll"><table><thead><tr><th>PRODUCT</th><th>MOVEMENT ID</th><th>CHANGE</th><th>REASON</th><th>STATUS</th></tr></thead><tbody>{recent.map(m=><tr key={m._id || m.id}><td><strong>{m.product}</strong><small>{m.sku}</small></td><td className="mono">{m.id}</td><td className={String(m.change).startsWith('-')?'negative':'positive-text'}>{m.change}</td><td>{m.reason}</td><td><StatusBadge>{m.status}</StatusBadge></td></tr>)}</tbody></table></div>
    </section>
  </div>
}

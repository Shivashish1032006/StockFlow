import { useEffect, useState } from 'react'
import { Search, Filter, Download, CheckCircle2, ShieldAlert } from 'lucide-react'
import SectionTitle from '../../components/SectionTitle'
import StatusBadge from '../../components/StatusBadge'
import { api } from '../../api'

export default function StockAnomalies({ onDataChange }) {
  const [filter, setFilter] = useState('All movements')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')

  async function load() {
    setError('')
    try {
      const { data } = await api.get('/stock-movements', {
        params: {
          status: filter !== 'All movements' ? filter : undefined,
          search: search || undefined,
        },
      })
      setRows(data)
    } catch {
      setError('Unable to load stock movements.')
    }
  }

  useEffect(() => {
    load()
  }, [filter, search])

  async function updateStatus(id, status) {
    try {
      await api.patch(`/stock-movements/${id}/status`, { status })
      await load()
      if (onDataChange) onDataChange()
    } catch {
      setError('Unable to update movement status.')
    }
  }

  function exportLog() {
    const header = ['Movement ID', 'Product', 'SKU', 'Change', 'Expected', 'Reason', 'Severity', 'Status']
    const csvRows = [header, ...rows.map((m) => [m.id, m.product, m.sku, m.changeFormatted, m.expectedFormatted, m.reason, m.severity, m.status])]
    const csv = csvRows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'stockflow-movements.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const flagged = rows.filter((r) => r.severity !== 'Normal').length
  const investigating = rows.filter((r) => r.status === 'Investigating').length
  const verified = rows.filter((r) => r.status === 'Verified').length

  return <div className="page-content">
    <SectionTitle eyebrow="INVENTORY CONTROL" title="Stock movement detection" description="Review unexpected inventory changes and investigate suspicious activity." action={<button className="btn btn-outline" onClick={exportLog}><Download size={15}/> Export log</button>}/>
    {error && <div className="sf-alert error">{error}</div>}
    <div className="stats-grid compact-stats">
      <div className="mini-stat"><span>Flagged movements</span><strong>{String(flagged).padStart(2, '0')}</strong><small className="text-red">{investigating} require immediate review</small></div>
      <div className="mini-stat"><span>Under investigation</span><strong>{String(investigating).padStart(2, '0')}</strong><small>Active review queue</small></div>
      <div className="mini-stat"><span>Verified movements</span><strong>{String(verified).padStart(2, '0')}</strong><small className="text-green">Matched with orders or receipts</small></div>
    </div>
    <div className="panel table-panel">
      <div className="table-toolbar"><div><h2>Movement activity</h2><p>Review and verify stock changes</p></div><div className="toolbar-actions"><div className="search-box table-search"><Search size={15}/><input placeholder="Search product or ID" value={search} onChange={e=>setSearch(e.target.value)}/></div><select className="filter-select" value={filter} onChange={e=>setFilter(e.target.value)}><option>All movements</option><option>Investigating</option><option>Pending review</option><option>Verified</option></select><button className="btn btn-outline btn-icon" type="button" onClick={load}><Filter size={15}/></button></div></div>
      <div className="table-scroll"><table><thead><tr><th>PRODUCT</th><th>MOVEMENT</th><th>ACTUAL CHANGE</th><th>EXPECTED</th><th>DATE</th><th>SEVERITY</th><th>STATUS</th><th></th></tr></thead><tbody>{rows.map(m=><tr key={m._id || m.id}><td><strong>{m.product}</strong><small>{m.sku}</small></td><td className="mono">{m.id}</td><td className={Number(m.change)<0?'negative':'positive-text'}>{m.changeFormatted}</td><td>{m.expectedFormatted}</td><td>{m.date}</td><td><StatusBadge>{m.severity}</StatusBadge></td><td><StatusBadge>{m.status}</StatusBadge></td><td>{m.status !== 'Verified' && <button className="row-action" title="Mark verified" onClick={()=>updateStatus(m._id, 'Verified')}><CheckCircle2 size={16}/></button>}</td></tr>)}</tbody></table></div>
      <div className="table-bottom"><span>Showing {rows.length} movements</span><div><button disabled>Previous</button><button disabled>Next</button></div></div>
    </div>
    <div className="info-banner"><ShieldAlert size={18}/><div><strong>How anomaly detection works</strong><p>StockFlow compares every inventory adjustment with linked orders, receipts, returns and approved corrections. Unmatched changes are flagged for administrator review.</p></div></div>
  </div>
}

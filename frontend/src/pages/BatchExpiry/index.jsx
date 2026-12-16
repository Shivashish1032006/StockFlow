import { useEffect, useState } from 'react'
import { Search, Plus, CalendarClock, Download } from 'lucide-react'
import SectionTitle from '../../components/SectionTitle'
import StatusBadge from '../../components/StatusBadge'
import { api } from '../../api'

const blankBatch = { batch: '', product: '', sku: '', quantity: 0, manufactured: '', expiry: '' }

export default function BatchExpiry({ onDataChange }) {
  const [filter, setFilter] = useState('All batches')
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState([])
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(blankBatch)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    setError('')
    try {
      const { data } = await api.get('/batches', {
        params: {
          status: filter !== 'All batches' ? filter : undefined,
          search: search || undefined,
        },
      })
      setRows(data)
    } catch {
      setError('Unable to load batch register.')
    }
  }

  useEffect(() => {
    load()
  }, [filter, search])

  async function saveBatch(e) {
    e.preventDefault()
    setError('')
    try {
      await api.post('/batches', form)
      setShowForm(false)
      setForm(blankBatch)
      setNotice('Batch added to FEFO register.')
      await load()
      if (onDataChange) onDataChange()
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to add batch.')
    }
  }

  function exportBatches() {
    const header = ['Batch', 'Product', 'SKU', 'Quantity', 'Manufactured', 'Expiry', 'Days Left', 'Status']
    const csvRows = [header, ...rows.map((b) => [b.batch, b.product, b.sku, b.quantity, b.manufactured, b.expiry, b.days, b.status])]
    const csv = csvRows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'stockflow-batches.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const expiringCount = rows.filter((b) => b.status === 'Expiring soon').length
  const expiredCount = rows.filter((b) => b.status === 'Expired').length

  return <div className="page-content">
    <SectionTitle eyebrow="INVENTORY LIFECYCLE" title="Batch & expiry management" description="Track batch-level quantities, shelf life and expiry risk across your products." action={<div className="title-actions"><button className="btn btn-outline" onClick={exportBatches}><Download size={15}/> Export</button><button className="btn btn-primary" onClick={()=>setShowForm(!showForm)}><Plus size={16}/> Add batch</button></div>}/>
    {error && <div className="sf-alert error">{error}</div>}
    {notice && <div className="sf-alert" onClick={()=>setNotice('')}>{notice} ×</div>}
    {showForm && (
      <div className="panel sf-form-panel">
        <div className="panel-heading"><h2>Register new batch</h2><button className="btn btn-outline" type="button" onClick={()=>setShowForm(false)}>Close</button></div>
        <form className="sf-form" onSubmit={saveBatch}>
          <label className="sf-field">Batch code<input required placeholder="BTH-2026-045" value={form.batch} onChange={e=>setForm({...form, batch:e.target.value})}/></label>
          <label className="sf-field">Product name<input required placeholder="Organic Almond Milk" value={form.product} onChange={e=>setForm({...form, product:e.target.value})}/></label>
          <label className="sf-field">SKU<input placeholder="DRK-204" value={form.sku} onChange={e=>setForm({...form, sku:e.target.value})}/></label>
          <label className="sf-field">Quantity<input type="number" min="0" required value={form.quantity} onChange={e=>setForm({...form, quantity:Number(e.target.value)})}/></label>
          <label className="sf-field">Manufactured<input type="date" value={form.manufactured} onChange={e=>setForm({...form, manufactured:e.target.value})}/></label>
          <label className="sf-field">Expiry date<input type="date" required value={form.expiry} onChange={e=>setForm({...form, expiry:e.target.value})}/></label>
          <button className="btn btn-primary" type="submit">Save batch</button>
        </form>
      </div>
    )}
    <div className="stats-grid compact-stats">
      <div className="mini-stat"><span>Total active batches</span><strong>{String(rows.length).padStart(2, '0')}</strong><small>Monitored via FEFO</small></div>
      <div className="mini-stat"><span>Expiring in 30 days</span><strong className="text-amber">{String(expiringCount).padStart(2, '0')}</strong><small>Review recommended</small></div>
      <div className="mini-stat"><span>Expired batches</span><strong className="text-red">{String(expiredCount).padStart(2, '0')}</strong><small>Blocked from sale</small></div>
    </div>
    <div className="panel table-panel">
      <div className="table-toolbar"><div><h2>Batch register</h2><p>Batch-level inventory and shelf-life overview</p></div><div className="toolbar-actions"><div className="search-box table-search"><Search size={15}/><input placeholder="Search batch or product" value={search} onChange={e=>setSearch(e.target.value)}/></div><select className="filter-select" value={filter} onChange={e=>setFilter(e.target.value)}><option>All batches</option><option>Expiring soon</option><option>Healthy</option><option>Expired</option></select></div></div>
      <div className="table-scroll"><table><thead><tr><th>BATCH / PRODUCT</th><th>QUANTITY</th><th>MANUFACTURED</th><th>EXPIRY DATE</th><th>SHELF LIFE</th><th>STATUS</th></tr></thead><tbody>{rows.map(b=><tr key={b._id || b.batch}><td><strong>{b.product}</strong><small className="mono">{b.batch} · {b.sku}</small></td><td>{b.quantity} units</td><td>{b.manufactured}</td><td>{b.expiry}</td><td>{b.days < 0 ? `${Math.abs(b.days)} days overdue` : `${b.days} days left`}</td><td><StatusBadge>{b.status}</StatusBadge></td></tr>)}</tbody></table></div>
      <div className="table-bottom"><span>Showing {rows.length} batches</span><div><button disabled>Previous</button><button disabled>Next</button></div></div>
    </div>
    <div className="info-banner"><CalendarClock size={18}/><div><strong>FEFO stock allocation</strong><p>First Expired, First Out: allocate stock from the valid batch with the nearest expiry date first. Expired batches should be blocked from fulfilment.</p></div></div>
  </div>
}

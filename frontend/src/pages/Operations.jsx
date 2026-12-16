import { useEffect, useMemo, useState } from 'react'
import { Plus, Search, RefreshCw, Trash2, Pencil, Package, Truck, ShoppingCart, ClipboardList, AlertTriangle, TrendingUp, Check, X } from 'lucide-react'
import { api } from '../api'

const money = n => `₹${Number(n || 0).toLocaleString('en-IN')}`
const configs = {
  inventory:{title:'Inventory management',eyebrow:'PRODUCT CATALOG',description:'Manage products, stock levels, pricing and reorder thresholds.',endpoint:'/products',icon:Package},
  suppliers:{title:'Supplier management',eyebrow:'SUPPLIER DIRECTORY',description:'Maintain supplier contacts and review their purchase history.',endpoint:'/suppliers',icon:Truck},
  orders:{title:'Order management',eyebrow:'CUSTOMER ORDERS',description:'Create orders and move them through processing, completion or cancellation.',endpoint:'/orders',icon:ShoppingCart},
  purchases:{title:'Purchase order management',eyebrow:'INBOUND SUPPLY',description:'Create supplier purchase orders and record received deliveries.',endpoint:'/purchase-orders',icon:ClipboardList},
  lowstock:{title:'Low-stock management',eyebrow:'REORDER MONITOR',description:'Products at or below their configured reorder level.',endpoint:'/low-stock',icon:AlertTriangle},
  forecast:{title:'Sales forecasting',eyebrow:'DEMAND PLANNING',description:'Demand estimates calculated from completed orders recorded in StockFlow.',endpoint:'/forecast',icon:TrendingUp}
}
const blankProduct={name:'',sku:'',category:'',quantity:0,reorderLevel:5,unitPrice:0,costPrice:0}
const blankSupplier={name:'',email:'',phone:'',address:''}

export default function Operations({type='inventory', onDataChange}){
 const cfg=configs[type]||configs.inventory
 const [rows,setRows]=useState([]),[products,setProducts]=useState([]),[suppliers,setSuppliers]=useState([])
 const [search,setSearch]=useState(''),[form,setForm]=useState(blankProduct),[editing,setEditing]=useState(null)
 const [showForm,setShowForm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [customer,setCustomer]=useState(''),[productId,setProductId]=useState(''),[qty,setQty]=useState(1)
 const [supplierId,setSupplierId]=useState(''),[poQty,setPoQty]=useState(1),[history,setHistory]=useState(null)
 const [adjustingId,setAdjustingId]=useState(null),[adjustDelta,setAdjustDelta]=useState('')
 const [confirmDeleteId,setConfirmDeleteId]=useState(null)

 const request=async(path,opts={})=>(await api({url:path,...opts})).data

 async function load(){
  setError('')
  try{
   const [data,ps,ss]=await Promise.all([request(cfg.endpoint+(type==='inventory'&&search?`?search=${encodeURIComponent(search)}`:'')),request('/products'),request('/suppliers')])
   setRows(type==='forecast'?data.items||[]:data);setProducts(ps);setSuppliers(ss)
   if(onDataChange) onDataChange()
  }catch(e){setError(e.response?.data?.message||'Could not load data from the StockFlow backend.')}
 }
 useEffect(()=>{setShowForm(false);setHistory(null);setAdjustingId(null);setConfirmDeleteId(null);load()},[type,search])

 function openCreate(){setEditing(null);setForm(type==='suppliers'?blankSupplier:blankProduct);setShowForm(true);setError('')}
 function openEdit(row){setEditing(row._id);setForm({...row});setShowForm(true)}

 async function save(e){
  e.preventDefault();setBusy(true);setError('')
  try{
   const path=cfg.endpoint
   if(editing) await request(`${path}/${editing}`,{method:'put',data:form})
   else await request(path,{method:'post',data:form})
   setShowForm(false);setNotice(editing?'Changes saved.':'Record created.');await load()
  }catch(e){setError(e.response?.data?.message||'Unable to save record.')}finally{setBusy(false)}
 }

 async function remove(id){
  try{await request(`${cfg.endpoint}/${id}`,{method:'delete'});setConfirmDeleteId(null);setNotice('Record deleted.');await load()}
  catch(e){setError(e.response?.data?.message||'Delete failed.')}
 }

 async function action(path,opts){
  try{await request(path,opts);setNotice('Action completed.');await load()}
  catch(e){setError(e.response?.data?.message||'Action failed.')}
 }

 async function submitAdjust(id){
  const d=Number(adjustDelta)
  if(!Number.isFinite(d)||d===0){setError('Enter a non-zero stock adjustment.');return}
  await action(`/products/${id}/adjust`,{method:'post',data:{delta:d,reason:'Manual adjustment'}})
  setAdjustingId(null);setAdjustDelta('')
 }

 async function createOrder(e){e.preventDefault();await action('/orders',{method:'post',data:{customer,items:[{productId,quantity:Number(qty)}]}});setCustomer('');}
 async function createPO(e){e.preventDefault();await action('/purchase-orders',{method:'post',data:{supplierId,items:[{productId,quantity:Number(poQty)}]}})}
 async function showHistory(id){try{setHistory(await request(`/suppliers/${id}/history`))}catch(e){setError('Unable to load supplier history.')}}

 const filtered=useMemo(()=>type==='suppliers'?rows.filter(x=>`${x.name} ${x.email} ${x.phone}`.toLowerCase().includes(search.toLowerCase())):rows,[rows,search,type])
 const field=(key,label,kind='text')=><label className="sf-field">{label}<input required={['name','sku'].includes(key)} type={kind} value={form[key]??''} onChange={e=>setForm({...form,[key]:kind==='number'?Number(e.target.value):e.target.value})}/></label>

 return <div className="page-content">
  <div className="section-title"><div><div className="eyebrow">{cfg.eyebrow}</div><h1>{cfg.title}</h1><p>{cfg.description}</p></div>
   <div className="title-actions"><button className="btn btn-outline" onClick={load}><RefreshCw size={14}/> Refresh</button>{['inventory','suppliers'].includes(type)&&<button className="btn btn-primary" onClick={openCreate}><Plus size={15}/> Add {type==='inventory'?'product':'supplier'}</button>}</div>
  </div>
  {error&&<div className="sf-alert error">{error}</div>}{notice&&<div className="sf-alert" onClick={()=>setNotice('')}>{notice} ×</div>}
  {type==='inventory'&&<div className="panel sf-toolbar"><div className="table-toolbar"><div><h2>Product catalog</h2><p>{rows.length} products</p></div><div className="toolbar-actions"><label className="search-box table-search"><Search size={14}/><input placeholder="Search products..." value={search} onChange={e=>setSearch(e.target.value)}/></label></div></div></div>}
  {type==='suppliers'&&<div className="panel sf-toolbar"><div className="table-toolbar"><div><h2>Suppliers</h2><p>{rows.length} registered suppliers</p></div><div className="toolbar-actions"><label className="search-box table-search"><Search size={14}/><input placeholder="Search suppliers..." value={search} onChange={e=>setSearch(e.target.value)}/></label></div></div></div>}
  {showForm&&<div className="panel sf-form-panel"><div className="panel-heading"><h2>{editing?'Edit':'Add'} {type==='inventory'?'product':'supplier'}</h2><button className="btn btn-outline" type="button" onClick={()=>setShowForm(false)}>Close</button></div>
   <form className="sf-form" onSubmit={save}>{type==='inventory'?<>{field('name','Product name')}{field('sku','SKU')}{field('category','Category')}{field('quantity','Current stock','number')}{field('reorderLevel','Reorder level','number')}{field('unitPrice','Selling price','number')}{field('costPrice','Unit cost','number')}</>:<>{field('name','Supplier name')}{field('email','Email','email')}{field('phone','Phone')}{field('address','Address')}</>}
   <button className="btn btn-primary" disabled={busy}>{busy?'Saving...':'Save'}</button></form></div>}
  {['orders','purchases'].includes(type)&&<div className="panel sf-form-panel"><h2>{type==='orders'?'Create customer order':'Create purchase order'}</h2><form className="sf-form" onSubmit={type==='orders'?createOrder:createPO}>
   {type==='orders'?<label className="sf-field">Customer name<input value={customer} onChange={e=>setCustomer(e.target.value)} required/></label>:<label className="sf-field">Supplier<select value={supplierId} onChange={e=>setSupplierId(e.target.value)} required><option value="">Select supplier</option>{suppliers.map(s=><option key={s._id} value={s._id}>{s.name}</option>)}</select></label>}
   <label className="sf-field">Product<select value={productId} onChange={e=>setProductId(e.target.value)} required><option value="">Select product</option>{products.map(p=><option key={p._id} value={p._id}>{p.name} (stock: {p.quantity})</option>)}</select></label>
   <label className="sf-field">Quantity<input type="number" min="1" value={type==='orders'?qty:poQty} onChange={e=>type==='orders'?setQty(e.target.value):setPoQty(e.target.value)}/></label>
   <button className="btn btn-primary"><Plus size={14}/> Create {type==='orders'?'order':'purchase order'}</button></form></div>}
  {type==='forecast'&&<div className="panel sf-toolbar"><h2>30-day demand forecast</h2><p>Average daily units are calculated from completed order history (30-day baseline).</p></div>}
  {type==='lowstock'&&<div className="info-banner"><AlertTriangle size={17}/><div><strong>Automatic reorder monitoring</strong><p>Stock is considered low when quantity is less than or equal to the product's reorder level. Alerts are generated when stock is saved or adjusted.</p></div></div>}
  <div className="panel sf-table-wrap"><div className="table-toolbar"><div><h2>{type==='lowstock'?'Items to reorder':type==='forecast'?'Forecast by product':cfg.title}</h2><p>Live records from your StockFlow database</p></div></div>
  {type==='inventory'&&<div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>Product</th><th>SKU</th><th>Category</th><th>Stock</th><th>Reorder at</th><th>Sell price</th><th>Actions</th></tr></thead><tbody>{filtered.map(p=><tr key={p._id}><td><b>{p.name}</b></td><td>{p.sku}</td><td>{p.category}</td><td><span className={p.quantity<=p.reorderLevel?'sf-low':''}>{p.quantity}</span></td><td>{p.reorderLevel}</td><td>{money(p.unitPrice)}</td><td>
    {adjustingId===p._id ? (
      <span className="toolbar-actions">
        <input className="filter-select" style={{width:78}} type="number" placeholder="+5 / -2" value={adjustDelta} onChange={e=>setAdjustDelta(e.target.value)}/>
        <button className="row-action" title="Apply adjustment" onClick={()=>submitAdjust(p._id)}><Check size={14}/></button>
        <button className="row-action" title="Cancel" onClick={()=>{setAdjustingId(null);setAdjustDelta('')}}><X size={14}/></button>
      </span>
    ) : confirmDeleteId===p._id ? (
      <span className="toolbar-actions">
        <button className="btn btn-outline" onClick={()=>remove(p._id)}>Delete</button>
        <button className="row-action" title="Cancel" onClick={()=>setConfirmDeleteId(null)}><X size={14}/></button>
      </span>
    ) : (
      <span className="toolbar-actions">
        <button className="row-action" title="Adjust stock" onClick={()=>{setAdjustingId(p._id);setAdjustDelta('')}}>±</button>
        <button className="row-action" title="Edit" onClick={()=>openEdit(p)}><Pencil size={14}/></button>
        <button className="row-action" title="Delete" onClick={()=>setConfirmDeleteId(p._id)}><Trash2 size={14}/></button>
      </span>
    )}
  </td></tr>)}</tbody></table></div>}
  {type==='suppliers'&&<div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>Supplier</th><th>Email</th><th>Phone</th><th>Address</th><th>History / Actions</th></tr></thead><tbody>{filtered.map(s=><tr key={s._id}><td><b>{s.name}</b></td><td>{s.email}</td><td>{s.phone}</td><td>{s.address}</td><td>
    {confirmDeleteId===s._id ? (
      <span className="toolbar-actions">
        <button className="btn btn-outline" onClick={()=>remove(s._id)}>Delete</button>
        <button className="row-action" title="Cancel" onClick={()=>setConfirmDeleteId(null)}><X size={14}/></button>
      </span>
    ) : (
      <span className="toolbar-actions">
        <button className="btn btn-outline" onClick={()=>showHistory(s._id)}>History</button>
        <button className="row-action" onClick={()=>openEdit(s)}><Pencil size={14}/></button>
        <button className="row-action" onClick={()=>setConfirmDeleteId(s._id)}><Trash2 size={14}/></button>
      </span>
    )}
  </td></tr>)}</tbody></table></div>}
  {type==='orders'&&<div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map(o=><tr key={o._id}><td>{o.orderCode || `#${o._id.slice(-6)}`}</td><td>{o.customer}</td><td>{o.items?.map(i=>`${i.productName} × ${i.quantity}`).join(', ')}</td><td>{money(o.total)}</td><td>{o.status}</td><td><span className="toolbar-actions">{o.status==='Pending'&&<button className="btn btn-outline" onClick={()=>action(`/orders/${o._id}/status`,{method:'patch',data:{status:'Processing'}})}>Process</button>}{o.status==='Processing'&&<button className="btn btn-outline" onClick={()=>action(`/orders/${o._id}/status`,{method:'patch',data:{status:'Completed'}})}>Complete</button>}{['Pending','Processing'].includes(o.status)&&<button className="row-action" title="Cancel" onClick={()=>action(`/orders/${o._id}/status`,{method:'patch',data:{status:'Cancelled'}})}>×</button>}</span></td></tr>)}</tbody></table></div>}
  {type==='purchases'&&<div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>PO number</th><th>Supplier</th><th>Items</th><th>Status</th><th>Delivery</th></tr></thead><tbody>{rows.map(po=><tr key={po._id}><td>{po.poCode || `#${po._id.slice(-6)}`}</td><td>{suppliers.find(s=>s._id===po.supplierId)?.name||'Supplier'}</td><td>{po.items?.map(i=>`${products.find(p=>p._id===i.productId)?.name||'Product'} × ${i.quantity}`).join(', ')}</td><td>{po.status}</td><td>{po.status!=='Received'&&<button className="btn btn-outline" onClick={()=>action(`/purchase-orders/${po._id}/receive`,{method:'patch',data:{}})}>Mark received</button>}</td></tr>)}</tbody></table></div>}
  {type==='lowstock'&&<div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>Product</th><th>SKU</th><th>Available</th><th>Reorder level</th><th>Shortfall</th></tr></thead><tbody>{rows.map(p=><tr key={p._id}><td><b>{p.name}</b></td><td>{p.sku}</td><td className="sf-low">{p.quantity}</td><td>{p.reorderLevel}</td><td>{Math.max(0,p.reorderLevel-p.quantity)}</td></tr>)}</tbody></table></div>}
  {type==='forecast'&&<div className="sf-table-scroll"><table className="sf-table"><thead><tr><th>Product</th><th>Units sold (baseline)</th><th>Daily average</th><th>Forecast demand</th><th>Current stock</th><th>Suggested reorder</th></tr></thead><tbody>{rows.map(p=><tr key={p.productId}><td><b>{p.name}</b></td><td>{p.units}</td><td>{p.averageDailyDemand}</td><td>{p.forecastDemand}</td><td>{p.currentStock}</td><td>{p.recommendedReorder}</td></tr>)}</tbody></table></div>}
  {!filtered.length&&type!=='forecast'&&<div className="empty-state">No records found yet. Add a record to get started.</div>}
  {type==='forecast'&&!rows.length&&<div className="empty-state">No completed sales history yet. Complete customer orders to generate demand estimates.</div>}
  </div>
  {history&&<div className="panel sf-form-panel"><div className="panel-heading"><h2>Supplier purchase history</h2><button className="btn btn-outline" onClick={()=>setHistory(null)}>Close</button></div>{history.length?history.map(h=><p key={h._id}>{h.poCode || `PO #${h._id.slice(-6)}`} — {h.status} — {new Date(h.createdAt).toLocaleDateString()}</p>):<p>No purchase orders for this supplier yet.</p>}</div>}
 </div>
}

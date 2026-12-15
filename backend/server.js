const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json());

const schema = new mongoose.Schema({}, { strict: false, timestamps: true });
const model = (name) => mongoose.models[name] || mongoose.model(name, schema, name.toLowerCase() + 's');
const Product = model('Product');
const Supplier = model('Supplier');
const Order = model('Order');
const PurchaseOrder = model('PurchaseOrder');
const StockMovement = model('StockMovement');
const Notification = model('Notification');

const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const clean = value => String(value || '').trim();
const notify = async (title, message, type='info') => Notification.create({ title, message, type, read:false });

app.get('/api/health', (req,res) => res.json({ success:true, message:'StockFlow API is running', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));

// Inventory
app.get('/api/products', asyncRoute(async (req,res) => {
  const q = clean(req.query.search);
  const filter = q ? { $or:[{name:{$regex:q,$options:'i'}},{sku:{$regex:q,$options:'i'}},{category:{$regex:q,$options:'i'}}] } : {};
  if (req.query.lowStock === 'true') filter.$expr = { $lte:['$quantity', { $ifNull:['$reorderLevel',0] }] };
  res.json(await Product.find(filter).sort({updatedAt:-1}));
}));
app.post('/api/products', asyncRoute(async (req,res) => {
  const p = await Product.create({ name:clean(req.body.name), sku:clean(req.body.sku), category:clean(req.body.category), quantity:Number(req.body.quantity||0), reorderLevel:Number(req.body.reorderLevel||0), unitPrice:Number(req.body.unitPrice||0), costPrice:Number(req.body.costPrice||0), supplierId:req.body.supplierId || null });
  if (p.quantity <= p.reorderLevel) await notify('Low stock', `${p.name} is at or below its reorder level.`, 'low-stock');
  res.status(201).json(p);
}));
app.put('/api/products/:id', asyncRoute(async (req,res) => {
  const p = await Product.findByIdAndUpdate(req.params.id, {$set:req.body}, {new:true,runValidators:true});
  if (!p) return res.status(404).json({message:'Product not found'});
  if (p.quantity <= p.reorderLevel) await notify('Low stock', `${p.name} has ${p.quantity} units remaining.`, 'low-stock');
  res.json(p);
}));
app.delete('/api/products/:id', asyncRoute(async (req,res) => { await Product.findByIdAndDelete(req.params.id); res.json({success:true}); }));
app.post('/api/products/:id/adjust', asyncRoute(async (req,res) => {
  const delta = Number(req.body.delta);
  if (!Number.isFinite(delta) || delta === 0) return res.status(400).json({message:'Enter a non-zero stock adjustment.'});
  const p = await Product.findById(req.params.id);
  if (!p) return res.status(404).json({message:'Product not found'});
  if (p.quantity + delta < 0) return res.status(400).json({message:'Stock cannot become negative.'});
  p.quantity += delta; await p.save();
  await StockMovement.create({productId:p._id, productName:p.name, change:delta, reason:clean(req.body.reason)||'Manual adjustment'});
  if (p.quantity <= p.reorderLevel) await notify('Low stock', `${p.name} has ${p.quantity} units remaining.`, 'low-stock');
  res.json(p);
}));

// Suppliers
app.get('/api/suppliers', asyncRoute(async (req,res) => res.json(await Supplier.find().sort({name:1}))));
app.post('/api/suppliers', asyncRoute(async (req,res) => res.status(201).json(await Supplier.create(req.body))));
app.put('/api/suppliers/:id', asyncRoute(async (req,res) => res.json(await Supplier.findByIdAndUpdate(req.params.id,{$set:req.body},{new:true}))));
app.delete('/api/suppliers/:id', asyncRoute(async (req,res) => { await Supplier.findByIdAndDelete(req.params.id); res.json({success:true}); }));
app.get('/api/suppliers/:id/history', asyncRoute(async (req,res) => res.json(await PurchaseOrder.find({supplierId:req.params.id}).sort({createdAt:-1}))));

// Customer orders
app.get('/api/orders', asyncRoute(async (req,res) => res.json(await Order.find().sort({createdAt:-1}))));
app.post('/api/orders', asyncRoute(async (req,res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({message:'Add at least one product.'});
  let total=0;
  for (const item of items) {
    const p=await Product.findById(item.productId);
    if (!p) return res.status(400).json({message:'A selected product does not exist.'});
    const qty=Number(item.quantity);
    if (!Number.isInteger(qty)||qty<1) return res.status(400).json({message:'Order quantities must be positive whole numbers.'});
    if (p.quantity<qty) return res.status(400).json({message:`Not enough stock for ${p.name}.`});
    item.productName=p.name; item.unitPrice=p.unitPrice; item.costPrice=p.costPrice; total += qty*p.unitPrice;
  }
  res.status(201).json(await Order.create({customer:clean(req.body.customer),items,total,status:'Pending'}));
}));
app.patch('/api/orders/:id/status', asyncRoute(async (req,res) => {
  const order=await Order.findById(req.params.id);
  if (!order) return res.status(404).json({message:'Order not found'});
  const next=clean(req.body.status);
  if (order.status==='Pending' && next==='Processing') {
    for (const item of order.items) {
      const p=await Product.findById(item.productId);
      if (!p || p.quantity<item.quantity) return res.status(400).json({message:`Insufficient stock for ${item.productName}.`});
    }
    for (const item of order.items) {
      const p=await Product.findById(item.productId); p.quantity-=item.quantity; await p.save();
      await StockMovement.create({productId:p._id,productName:p.name,change:-item.quantity,reason:`Order ${order._id}`});
      if (p.quantity<=p.reorderLevel) await notify('Low stock',`${p.name} has ${p.quantity} units remaining.`,'low-stock');
    }
  } else if (order.status==='Processing' && next==='Cancelled') {
    for (const item of order.items) { const p=await Product.findById(item.productId); if(p){p.quantity+=item.quantity;await p.save();} }
  } else if (!(order.status==='Processing' && next==='Completed') && !(order.status==='Pending' && next==='Cancelled')) {
    return res.status(400).json({message:'Invalid order status transition.'});
  }
  order.status=next; await order.save();
  if(next==='Completed') await notify('Order completed',`Order ${order._id} was completed.`,'order');
  res.json(order);
}));

// Purchase orders
app.get('/api/purchase-orders', asyncRoute(async (req,res) => res.json(await PurchaseOrder.find().sort({createdAt:-1}))));
app.post('/api/purchase-orders', asyncRoute(async (req,res) => {
  if (!req.body.supplierId || !Array.isArray(req.body.items) || !req.body.items.length) return res.status(400).json({message:'Choose a supplier and add items.'});
  res.status(201).json(await PurchaseOrder.create({supplierId:req.body.supplierId,items:req.body.items,status:'Ordered'}));
}));
app.patch('/api/purchase-orders/:id/receive', asyncRoute(async (req,res) => {
  const po=await PurchaseOrder.findById(req.params.id);
  if(!po) return res.status(404).json({message:'Purchase order not found'});
  if(po.status==='Received') return res.status(400).json({message:'This purchase order is already received.'});
  for(const line of po.items){
    const received=Number(req.body.received?.[String(line.productId)] ?? line.quantity);
    if(!Number.isInteger(received)||received<0||received>line.quantity) return res.status(400).json({message:'Received quantities must be between zero and ordered quantity.'});
    if(received){const p=await Product.findById(line.productId);if(!p)return res.status(400).json({message:'Product not found'});p.quantity+=received;await p.save();await StockMovement.create({productId:p._id,productName:p.name,change:received,reason:`Purchase order ${po._id}`});}
  }
  po.status='Received'; await po.save(); await notify('Delivery received',`Purchase order ${po._id} has been received.`,'delivery'); res.json(po);
}));

// Stock alerts, movement history and forecast
app.get('/api/low-stock', asyncRoute(async (req,res) => res.json(await Product.find({$expr:{$lte:['$quantity',{$ifNull:['$reorderLevel',0]}]}}).sort({quantity:1}))));
app.get('/api/stock-movements', asyncRoute(async (req,res) => res.json(await StockMovement.find().sort({createdAt:-1}).limit(200))));
app.get('/api/forecast', asyncRoute(async (req,res) => {
  const orders=await Order.find({status:'Completed'});
  const totals={};
  for(const o of orders) for(const i of o.items){const key=String(i.productId);totals[key]??={productId:key,name:i.productName,units:0};totals[key].units+=Number(i.quantity||0);}
  const days=Math.max(1,Number(req.query.days)||30);
  const result=await Promise.all(Object.values(totals).map(async x=>{const p=await Product.findById(x.productId);const daily=x.units/30;return {...x,averageDailyDemand:Number(daily.toFixed(2)),forecastDemand:Math.ceil(daily*days),currentStock:p?.quantity??0,recommendedReorder:Math.max(0,Math.ceil(daily*days)-(p?.quantity??0))};}));
  res.json({basedOn:'Completed orders recorded in the system',periodDays:days,items:result});
}));
app.get('/api/notifications', asyncRoute(async (req,res) => res.json(await Notification.find().sort({createdAt:-1}).limit(100))));
app.patch('/api/notifications/:id/read', asyncRoute(async (req,res) => res.json(await Notification.findByIdAndUpdate(req.params.id,{read:true},{new:true}))));

app.use((err,req,res,next)=>{ console.error(err); res.status(500).json({message:err.message||'Internal server error'}); });
const PORT=Number(process.env.PORT)||5000;
async function start(){
  if(!process.env.MONGO_URI){console.error('Set MONGO_URI in backend/.env');process.exit(1);}
  try { await mongoose.connect(process.env.MONGO_URI); console.log('MongoDB connected'); }
  catch(e){console.error('MongoDB connection failed:',e.message);process.exit(1);}
  const server=app.listen(PORT,()=>console.log(`StockFlow API running at http://localhost:${PORT}`));
  server.on('error',e=>{console.error(`Cannot start server on port ${PORT}: ${e.message}`);process.exit(1);});
}
start();

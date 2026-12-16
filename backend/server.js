const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config();

const { store, hashPassword, verifyPassword, computeBatchMeta } = require('./store');

const app = express();
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');

// Security & middleware
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const allowedOrigin = process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',').map((s) => s.trim()) : true;
app.use(cors({ origin: allowedOrigin, credentials: true }));
app.use(express.json({ limit: '1mb' }));

// Helpers
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const clean = (value) => String(value ?? '').trim();
const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

function signToken(payload) {
  const data = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    return JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

async function notify(title, message, type = 'info') {
  return store.create('Notification', {
    title: clean(title),
    message: clean(message),
    type,
    read: false,
  });
}

function formatRelativeTime(iso) {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return 'Yesterday';
  return `${days} days ago`;
}

// Health check
app.get(
  '/api/health',
  asyncRoute(async (req, res) => {
    const [products, suppliers, orders, purchaseOrders] = await Promise.all([
      store.list('Product'),
      store.list('Supplier'),
      store.list('Order'),
      store.list('PurchaseOrder'),
    ]);
    res.json({
      success: true,
      message: 'StockFlow API is running',
      database: store.isMongo() ? 'connected' : 'in-memory',
      uptimeSeconds: Math.round(process.uptime()),
      counts: {
        products: products.length,
        suppliers: suppliers.length,
        orders: orders.length,
        purchaseOrders: purchaseOrders.length,
      },
    });
  })
);

// Authentication
app.post(
  '/api/auth/signup',
  asyncRoute(async (req, res) => {
    const name = clean(req.body.name);
    const email = clean(req.body.email).toLowerCase();
    const password = String(req.body.password || '');

    if (!name) return res.status(400).json({ message: 'Please enter your full name.' });
    if (!email || !email.includes('@')) return res.status(400).json({ message: 'Please enter a valid email address.' });
    if (password.length < 6) return res.status(400).json({ message: 'Password must contain at least 6 characters.' });

    const existing = await store.findOne('User', (u) => String(u.email).toLowerCase() === email);
    if (existing) return res.status(409).json({ message: 'An account with this email already exists.' });

    const created = await store.create('User', {
      name,
      email,
      role: 'Operations Manager',
      passwordHash: hashPassword(password),
    });

    const user = { _id: created._id, name: created.name, email: created.email, role: created.role };
    const token = signToken({ sub: created._id, email: created.email });
    res.status(201).json({ user, token });
  })
);

app.post(
  '/api/auth/login',
  asyncRoute(async (req, res) => {
    const email = clean(req.body.email).toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({ message: 'Please enter your email and password.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must contain at least 6 characters.' });
    }

    const existing = await store.findOne('User', (u) => String(u.email).toLowerCase() === email);
    if (!existing || !verifyPassword(password, existing.passwordHash)) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const user = {
      _id: existing._id,
      name: existing.name,
      email: existing.email,
      role: existing.role || 'Workspace Admin',
    };
    const token = signToken({ sub: existing._id, email: existing.email });
    res.json({ user, token });
  })
);

app.get(
  '/api/auth/me',
  asyncRoute(async (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const decoded = verifyToken(token);
    if (!decoded) return res.status(401).json({ message: 'Unauthorized' });

    const existing = await store.getById('User', decoded.sub);
    if (!existing) return res.status(401).json({ message: 'User not found' });

    res.json({
      user: {
        _id: existing._id,
        name: existing.name,
        email: existing.email,
        role: existing.role || 'Workspace Admin',
      },
    });
  })
);

// Inventory / Products
app.get(
  '/api/products',
  asyncRoute(async (req, res) => {
    const q = clean(req.query.search).toLowerCase();
    const category = clean(req.query.category).toLowerCase();
    const lowStock = req.query.lowStock === 'true';

    let products = await store.list('Product', { sort: { updatedAt: -1 } });
    if (q) {
      products = products.filter(
        (p) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.sku || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q)
      );
    }
    if (category) {
      products = products.filter((p) => String(p.category || '').toLowerCase() === category);
    }
    if (lowStock) {
      products = products.filter((p) => num(p.quantity) <= num(p.reorderLevel));
    }
    res.json(products);
  })
);

app.get(
  '/api/products/:id',
  asyncRoute(async (req, res) => {
    const product = await store.getById('Product', req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    res.json(product);
  })
);

app.post(
  '/api/products',
  asyncRoute(async (req, res) => {
    const name = clean(req.body.name);
    const sku = clean(req.body.sku).toUpperCase();
    const category = clean(req.body.category) || 'General';
    const quantity = num(req.body.quantity, NaN);
    const reorderLevel = num(req.body.reorderLevel, 0);
    const unitPrice = num(req.body.unitPrice, 0);
    const costPrice = num(req.body.costPrice, 0);

    if (!name || !sku) {
      return res.status(400).json({ message: 'Product name and SKU are required.' });
    }
    if (!Number.isFinite(quantity) || quantity < 0 || reorderLevel < 0 || unitPrice < 0 || costPrice < 0) {
      return res.status(400).json({ message: 'Stock and price values must be non-negative numbers.' });
    }

    const dup = await store.findOne('Product', (p) => String(p.sku || '').toUpperCase() === sku);
    if (dup) {
      return res.status(409).json({ message: `A product with SKU ${sku} already exists.` });
    }

    const product = await store.create('Product', {
      name,
      sku,
      category,
      quantity,
      reorderLevel,
      unitPrice,
      costPrice,
      supplierId: req.body.supplierId || null,
    });

    if (quantity > 0) {
      await store.create('StockMovement', {
        movementCode: `MOV-${Math.floor(1000 + Math.random() * 9000)}`,
        productId: product._id,
        productName: product.name,
        sku: product.sku,
        change: quantity,
        expected: quantity,
        reason: 'Initial catalog stock',
        severity: 'Normal',
        status: 'Verified',
      });
    }

    if (product.quantity <= product.reorderLevel) {
      await notify('Low stock', `${product.name} is at or below its reorder level.`, 'low-stock');
    }

    res.status(201).json(product);
  })
);

app.put(
  '/api/products/:id',
  asyncRoute(async (req, res) => {
    const existing = await store.getById('Product', req.params.id);
    if (!existing) return res.status(404).json({ message: 'Product not found.' });

    const name = req.body.name !== undefined ? clean(req.body.name) : existing.name;
    const sku = req.body.sku !== undefined ? clean(req.body.sku).toUpperCase() : existing.sku;
    const category = req.body.category !== undefined ? clean(req.body.category) : existing.category;
    const quantity = req.body.quantity !== undefined ? num(req.body.quantity, NaN) : existing.quantity;
    const reorderLevel = req.body.reorderLevel !== undefined ? num(req.body.reorderLevel, NaN) : existing.reorderLevel;
    const unitPrice = req.body.unitPrice !== undefined ? num(req.body.unitPrice, NaN) : existing.unitPrice;
    const costPrice = req.body.costPrice !== undefined ? num(req.body.costPrice, NaN) : existing.costPrice;

    if (!name || !sku) {
      return res.status(400).json({ message: 'Product name and SKU are required.' });
    }
    if ([quantity, reorderLevel, unitPrice, costPrice].some((v) => !Number.isFinite(v) || v < 0)) {
      return res.status(400).json({ message: 'Stock and price values must be non-negative numbers.' });
    }

    const dup = await store.findOne(
      'Product',
      (p) => String(p._id) !== String(existing._id) && String(p.sku || '').toUpperCase() === sku
    );
    if (dup) {
      return res.status(409).json({ message: `Another product already uses SKU ${sku}.` });
    }

    const updated = await store.updateById('Product', existing._id, {
      name,
      sku,
      category,
      quantity,
      reorderLevel,
      unitPrice,
      costPrice,
      supplierId: req.body.supplierId !== undefined ? req.body.supplierId : existing.supplierId,
    });

    if (updated.quantity <= updated.reorderLevel) {
      await notify('Low stock', `${updated.name} has ${updated.quantity} units remaining.`, 'low-stock');
    }
    res.json(updated);
  })
);

app.delete(
  '/api/products/:id',
  asyncRoute(async (req, res) => {
    const deleted = await store.deleteById('Product', req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Product not found.' });
    res.json({ success: true });
  })
);

app.post(
  '/api/products/:id/adjust',
  asyncRoute(async (req, res) => {
    const delta = Number(req.body.delta);
    if (!Number.isFinite(delta) || delta === 0) {
      return res.status(400).json({ message: 'Enter a non-zero stock adjustment.' });
    }
    const p = await store.getById('Product', req.params.id);
    if (!p) return res.status(404).json({ message: 'Product not found.' });

    const nextQty = num(p.quantity) + delta;
    if (nextQty < 0) {
      return res.status(400).json({ message: 'Stock cannot become negative.' });
    }

    const updated = await store.updateById('Product', p._id, { quantity: nextQty });
    const isUnmatchedLargeDrop = delta <= -25;
    await store.create('StockMovement', {
      movementCode: `MOV-${Math.floor(1000 + Math.random() * 9000)}`,
      productId: p._id,
      productName: p.name,
      sku: p.sku,
      change: delta,
      expected: isUnmatchedLargeDrop ? 0 : delta,
      reason: clean(req.body.reason) || 'Manual adjustment',
      severity: delta <= -40 ? 'Critical' : isUnmatchedLargeDrop ? 'High' : 'Normal',
      status: isUnmatchedLargeDrop ? 'Investigating' : 'Verified',
    });

    if (isUnmatchedLargeDrop) {
      await notify(
        'Unusual stock movement detected',
        `${Math.abs(delta)} units of ${p.name} adjusted manually without a linked order.`,
        'anomaly'
      );
    }

    if (updated.quantity <= num(updated.reorderLevel)) {
      await notify('Low stock', `${updated.name} has ${updated.quantity} units remaining.`, 'low-stock');
    }

    res.json(updated);
  })
);

// Suppliers
app.get(
  '/api/suppliers',
  asyncRoute(async (req, res) => {
    const q = clean(req.query.search).toLowerCase();
    let list = await store.list('Supplier', { sort: { name: 1 } });
    if (q) {
      list = list.filter((s) =>
        `${s.name} ${s.email} ${s.phone} ${s.address}`.toLowerCase().includes(q)
      );
    }
    res.json(list);
  })
);

app.post(
  '/api/suppliers',
  asyncRoute(async (req, res) => {
    const name = clean(req.body.name);
    if (!name) return res.status(400).json({ message: 'Supplier name is required.' });
    const supplier = await store.create('Supplier', {
      name,
      email: clean(req.body.email),
      phone: clean(req.body.phone),
      address: clean(req.body.address),
    });
    res.status(201).json(supplier);
  })
);

app.put(
  '/api/suppliers/:id',
  asyncRoute(async (req, res) => {
    const existing = await store.getById('Supplier', req.params.id);
    if (!existing) return res.status(404).json({ message: 'Supplier not found.' });
    const name = req.body.name !== undefined ? clean(req.body.name) : existing.name;
    if (!name) return res.status(400).json({ message: 'Supplier name is required.' });

    const updated = await store.updateById('Supplier', existing._id, {
      name,
      email: req.body.email !== undefined ? clean(req.body.email) : existing.email,
      phone: req.body.phone !== undefined ? clean(req.body.phone) : existing.phone,
      address: req.body.address !== undefined ? clean(req.body.address) : existing.address,
    });
    res.json(updated);
  })
);

app.delete(
  '/api/suppliers/:id',
  asyncRoute(async (req, res) => {
    const deleted = await store.deleteById('Supplier', req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Supplier not found.' });
    res.json({ success: true });
  })
);

app.get(
  '/api/suppliers/:id/history',
  asyncRoute(async (req, res) => {
    const pos = await store.list('PurchaseOrder', { sort: { createdAt: -1 } });
    res.json(pos.filter((po) => String(po.supplierId) === String(req.params.id)));
  })
);

// Customer Orders
app.get(
  '/api/orders',
  asyncRoute(async (req, res) => {
    res.json(await store.list('Order', { sort: { createdAt: -1 } }));
  })
);

app.post(
  '/api/orders',
  asyncRoute(async (req, res) => {
    const customer = clean(req.body.customer);
    if (!customer) return res.status(400).json({ message: 'Customer name is required.' });

    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    if (!rawItems.length) return res.status(400).json({ message: 'Add at least one product.' });

    let total = 0;
    const normalizedItems = [];
    for (const item of rawItems) {
      const p = await store.getById('Product', item.productId);
      if (!p) return res.status(400).json({ message: 'A selected product does not exist.' });
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1) {
        return res.status(400).json({ message: 'Order quantities must be positive whole numbers.' });
      }
      if (num(p.quantity) < qty) {
        return res.status(400).json({ message: `Not enough stock for ${p.name}.` });
      }
      normalizedItems.push({
        productId: p._id,
        productName: p.name,
        quantity: qty,
        unitPrice: num(p.unitPrice),
        costPrice: num(p.costPrice),
      });
      total += qty * num(p.unitPrice);
    }

    const orderCode = `ORD-${Math.floor(8800 + Math.random() * 1199)}`;
    const order = await store.create('Order', {
      orderCode,
      customer,
      items: normalizedItems,
      total,
      status: 'Pending',
    });

    await notify('New customer order', `Order ${orderCode} for ${customer} is awaiting processing.`, 'order');
    res.status(201).json(order);
  })
);

app.patch(
  '/api/orders/:id/status',
  asyncRoute(async (req, res) => {
    const order = await store.getById('Order', req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found.' });

    const next = clean(req.body.status);
    if (order.status === 'Pending' && next === 'Processing') {
      for (const item of order.items || []) {
        const p = await store.getById('Product', item.productId);
        if (!p || num(p.quantity) < num(item.quantity)) {
          return res.status(400).json({ message: `Insufficient stock for ${item.productName}.` });
        }
      }
      for (const item of order.items || []) {
        const p = await store.getById('Product', item.productId);
        const newQty = num(p.quantity) - num(item.quantity);
        await store.updateById('Product', p._id, { quantity: newQty });
        await store.create('StockMovement', {
          movementCode: `MOV-${Math.floor(1000 + Math.random() * 9000)}`,
          productId: p._id,
          productName: p.name,
          sku: p.sku,
          change: -num(item.quantity),
          expected: -num(item.quantity),
          reason: `Order #${order.orderCode || order._id.slice(-6)}`,
          severity: 'Normal',
          status: 'Verified',
        });
        if (newQty <= num(p.reorderLevel)) {
          await notify('Low stock', `${p.name} has ${newQty} units remaining.`, 'low-stock');
        }
      }
    } else if (order.status === 'Processing' && next === 'Cancelled') {
      for (const item of order.items || []) {
        const p = await store.getById('Product', item.productId);
        if (p) {
          await store.updateById('Product', p._id, { quantity: num(p.quantity) + num(item.quantity) });
          await store.create('StockMovement', {
            movementCode: `MOV-${Math.floor(1000 + Math.random() * 9000)}`,
            productId: p._id,
            productName: p.name,
            sku: p.sku,
            change: num(item.quantity),
            expected: num(item.quantity),
            reason: `Cancelled Order #${order.orderCode || order._id.slice(-6)}`,
            severity: 'Normal',
            status: 'Verified',
          });
        }
      }
    } else if (!(order.status === 'Processing' && next === 'Completed') && !(order.status === 'Pending' && next === 'Cancelled')) {
      return res.status(400).json({ message: 'Invalid order status transition.' });
    }

    const updated = await store.updateById('Order', order._id, { status: next });
    if (next === 'Completed') {
      await notify('Order completed', `Order ${order.orderCode || order._id.slice(-6)} was completed.`, 'order');
    }
    res.json(updated);
  })
);

// Purchase Orders
app.get(
  '/api/purchase-orders',
  asyncRoute(async (req, res) => {
    res.json(await store.list('PurchaseOrder', { sort: { createdAt: -1 } }));
  })
);

app.post(
  '/api/purchase-orders',
  asyncRoute(async (req, res) => {
    if (!req.body.supplierId || !Array.isArray(req.body.items) || !req.body.items.length) {
      return res.status(400).json({ message: 'Choose a supplier and add items.' });
    }
    const supplier = await store.getById('Supplier', req.body.supplierId);
    if (!supplier) return res.status(400).json({ message: 'Selected supplier not found.' });

    let totalUnits = 0;
    let estimatedValue = 0;
    const normalizedItems = [];
    for (const item of req.body.items) {
      const p = await store.getById('Product', item.productId);
      if (!p) return res.status(400).json({ message: 'Selected product not found.' });
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1) {
        return res.status(400).json({ message: 'Purchase quantities must be positive whole numbers.' });
      }
      totalUnits += qty;
      estimatedValue += qty * num(p.costPrice || p.unitPrice);
      normalizedItems.push({ productId: p._id, quantity: qty });
    }

    const poCode = `PO-${Math.floor(2100 + Math.random() * 899)}`;
    const po = await store.create('PurchaseOrder', {
      poCode,
      supplierId: supplier._id,
      items: normalizedItems,
      status: 'Ordered',
    });

    await notify(
      'Purchase order created',
      `${poCode} · ${supplier.name} · ${totalUnits} units · ₹${estimatedValue.toLocaleString('en-IN')} estimated value.`,
      'approval'
    );
    res.status(201).json(po);
  })
);

app.patch(
  '/api/purchase-orders/:id/receive',
  asyncRoute(async (req, res) => {
    const po = await store.getById('PurchaseOrder', req.params.id);
    if (!po) return res.status(404).json({ message: 'Purchase order not found.' });
    if (po.status === 'Received') {
      return res.status(400).json({ message: 'This purchase order is already received.' });
    }

    for (const line of po.items || []) {
      const received = Number(req.body.received?.[String(line.productId)] ?? line.quantity);
      if (!Number.isInteger(received) || received < 0 || received > line.quantity) {
        return res.status(400).json({ message: 'Received quantities must be between zero and ordered quantity.' });
      }
      if (received > 0) {
        const p = await store.getById('Product', line.productId);
        if (!p) return res.status(400).json({ message: 'Product not found.' });
        await store.updateById('Product', p._id, { quantity: num(p.quantity) + received });
        await store.create('StockMovement', {
          movementCode: `MOV-${Math.floor(1000 + Math.random() * 9000)}`,
          productId: p._id,
          productName: p.name,
          sku: p.sku,
          change: received,
          expected: received,
          reason: `Purchase receipt (${po.poCode || po._id.slice(-6)})`,
          severity: 'Normal',
          status: 'Verified',
        });
      }
    }

    const updated = await store.updateById('PurchaseOrder', po._id, { status: 'Received' });
    await notify('Delivery received', `Purchase order ${po.poCode || po._id.slice(-6)} has been received.`, 'delivery');
    res.json(updated);
  })
);

// Low stock, movements, forecast
app.get(
  '/api/low-stock',
  asyncRoute(async (req, res) => {
    const products = await store.list('Product', { sort: { quantity: 1 } });
    res.json(products.filter((p) => num(p.quantity) <= num(p.reorderLevel)));
  })
);

app.get(
  '/api/stock-movements',
  asyncRoute(async (req, res) => {
    const statusFilter = clean(req.query.status);
    const search = clean(req.query.search).toLowerCase();
    let list = await store.list('StockMovement', { sort: { createdAt: -1 }, limit: 200 });

    if (statusFilter && statusFilter !== 'All movements') {
      list = list.filter((m) => String(m.status || 'Verified') === statusFilter);
    }
    if (search) {
      list = list.filter((m) =>
        `${m.productName || m.product} ${m.sku || ''} ${m.movementCode || ''} ${m.reason || ''}`
          .toLowerCase()
          .includes(search)
      );
    }

    const enriched = list.map((m) => ({
      ...m,
      id: m.movementCode || `MOV-${String(m._id).slice(-4).toUpperCase()}`,
      product: m.productName || m.product || 'Unknown product',
      sku: m.sku || '—',
      changeFormatted: `${num(m.change) > 0 ? '+' : ''}${num(m.change)} units`,
      expectedFormatted: `${num(m.expected ?? m.change) > 0 ? '+' : ''}${num(m.expected ?? m.change)} units`,
      date: formatRelativeTime(m.createdAt),
      severity: m.severity || 'Normal',
      status: m.status || 'Verified',
    }));

    res.json(enriched);
  })
);

app.patch(
  '/api/stock-movements/:id/status',
  asyncRoute(async (req, res) => {
    const nextStatus = clean(req.body.status);
    if (!['Investigating', 'Pending review', 'Verified'].includes(nextStatus)) {
      return res.status(400).json({ message: 'Invalid movement status.' });
    }
    const updated = await store.updateById('StockMovement', req.params.id, { status: nextStatus });
    if (!updated) return res.status(404).json({ message: 'Stock movement not found.' });
    res.json(updated);
  })
);

app.get(
  '/api/forecast',
  asyncRoute(async (req, res) => {
    const orders = (await store.list('Order')).filter((o) => o.status === 'Completed');
    const totals = {};
    for (const o of orders) {
      for (const i of o.items || []) {
        const key = String(i.productId);
        totals[key] ??= { productId: key, name: i.productName, units: 0 };
        totals[key].units += num(i.quantity);
      }
    }
    const days = Math.max(1, num(req.query.days, 30));
    const products = await store.list('Product');
    const byId = new Map(products.map((p) => [String(p._id), p]));

    const items = Object.values(totals).map((x) => {
      const p = byId.get(x.productId);
      const daily = x.units / 30;
      const forecastDemand = Math.ceil(daily * days);
      const currentStock = p ? num(p.quantity) : 0;
      return {
        ...x,
        averageDailyDemand: Number(daily.toFixed(2)),
        forecastDemand,
        currentStock,
        recommendedReorder: Math.max(0, forecastDemand - currentStock),
      };
    });

    res.json({
      basedOn: 'Completed orders recorded in the system',
      periodDays: days,
      items,
    });
  })
);

// Batch & Expiry Management
app.get(
  '/api/batches',
  asyncRoute(async (req, res) => {
    const statusFilter = clean(req.query.status);
    const search = clean(req.query.search).toLowerCase();
    const raw = await store.list('Batch', { sort: { expiry: 1 } });

    let batches = raw.map((b) => {
      const meta = computeBatchMeta(b.expiry);
      return {
        ...b,
        days: meta.days,
        status: meta.status,
      };
    });

    if (statusFilter && statusFilter !== 'All batches') {
      batches = batches.filter((b) => b.status === statusFilter);
    }
    if (search) {
      batches = batches.filter((b) =>
        `${b.batch} ${b.product} ${b.sku}`.toLowerCase().includes(search)
      );
    }

    res.json(batches);
  })
);

app.post(
  '/api/batches',
  asyncRoute(async (req, res) => {
    const batch = clean(req.body.batch);
    const product = clean(req.body.product);
    const sku = clean(req.body.sku).toUpperCase();
    const quantity = num(req.body.quantity, NaN);
    const manufactured = clean(req.body.manufactured);
    const expiry = clean(req.body.expiry);

    if (!batch || !product || !expiry) {
      return res.status(400).json({ message: 'Batch code, product name, and expiry date are required.' });
    }
    if (!Number.isFinite(quantity) || quantity < 0) {
      return res.status(400).json({ message: 'Quantity must be a non-negative number.' });
    }

    const meta = computeBatchMeta(expiry);
    const created = await store.create('Batch', {
      batch,
      product,
      sku: sku || 'GEN-001',
      quantity,
      manufactured: manufactured || new Date().toISOString().slice(0, 10),
      expiry,
    });

    if (meta.status === 'Expiring soon') {
      await notify('Batch nearing expiry', `Batch ${batch} (${product}) expires in ${meta.days} days.`, 'expiry');
    } else if (meta.status === 'Expired') {
      await notify('Expired batch recorded', `Batch ${batch} (${product}) is expired and blocked from sale.`, 'expiry');
    }

    res.status(201).json({ ...created, ...meta });
  })
);

// Notifications
app.get(
  '/api/notifications',
  asyncRoute(async (req, res) => {
    const filter = clean(req.query.filter);
    let list = await store.list('Notification', { sort: { createdAt: -1 }, limit: 100 });
    if (filter === 'Unread') list = list.filter((n) => !n.read);
    if (filter === 'Read') list = list.filter((n) => Boolean(n.read));

    res.json(
      list.map((n) => ({
        ...n,
        unread: !n.read,
        time: formatRelativeTime(n.createdAt),
      }))
    );
  })
);

app.patch(
  '/api/notifications/read-all',
  asyncRoute(async (req, res) => {
    await store.updateMany('Notification', (n) => !n.read, { read: true });
    res.json({ success: true });
  })
);

app.patch(
  '/api/notifications/:id/read',
  asyncRoute(async (req, res) => {
    const updated = await store.updateById('Notification', req.params.id, { read: true });
    if (!updated) return res.status(404).json({ message: 'Notification not found.' });
    res.json({ ...updated, unread: false, time: formatRelativeTime(updated.createdAt) });
  })
);

// Dashboard Summary & Profit Analytics
app.get(
  '/api/dashboard/summary',
  asyncRoute(async (req, res) => {
    const [products, orders, batches, notifications, movements] = await Promise.all([
      store.list('Product'),
      store.list('Order'),
      store.list('Batch'),
      store.list('Notification', { sort: { createdAt: -1 } }),
      store.list('StockMovement', { sort: { createdAt: -1 } }),
    ]);

    const totalInventoryValue = products.reduce(
      (sum, p) => sum + num(p.quantity) * num(p.unitPrice),
      0
    );
    const lowStockProducts = products.filter((p) => num(p.quantity) <= num(p.reorderLevel));
    const criticalMovements = movements.filter(
      (m) => m.severity === 'Critical' || m.status === 'Investigating'
    );
    const enrichedBatches = batches.map((b) => ({ ...b, ...computeBatchMeta(b.expiry) }));
    const expiringBatches = enrichedBatches.filter((b) => b.status === 'Expiring soon');
    const unreadNotifications = notifications.filter((n) => !n.read);

    const completedOrders = orders.filter((o) => o.status === 'Completed');
    let totalRevenue = 0;
    let totalCost = 0;
    for (const o of completedOrders) {
      for (const item of o.items || []) {
        totalRevenue += num(item.quantity) * num(item.unitPrice);
        totalCost += num(item.quantity) * num(item.costPrice);
      }
    }

    res.json({
      totalInventoryValue,
      activeProducts: products.length,
      lowStockCount: lowStockProducts.length,
      criticalAlerts: criticalMovements.length + lowStockProducts.length,
      expiringBatchesCount: expiringBatches.length,
      unreadNotificationsCount: unreadNotifications.length,
      anomalyBadgeCount: movements.filter((m) => m.status !== 'Verified').length,
      totalRevenue,
      grossProfit: totalRevenue - totalCost,
      priorityAlerts: unreadNotifications.slice(0, 4).map((n) => ({
        ...n,
        time: formatRelativeTime(n.createdAt),
      })),
      recentMovements: movements.slice(0, 5).map((m) => ({
        ...m,
        id: m.movementCode || `MOV-${String(m._id).slice(-4).toUpperCase()}`,
        product: m.productName || m.product,
        sku: m.sku || '—',
        change: `${num(m.change) > 0 ? '+' : ''}${num(m.change)} units`,
        status: m.status || 'Verified',
      })),
    });
  })
);

app.get(
  '/api/analytics/profit',
  asyncRoute(async (req, res) => {
    const [orders, products] = await Promise.all([
      store.list('Order'),
      store.list('Product'),
    ]);
    const completed = orders.filter((o) => o.status === 'Completed');
    const productById = new Map(products.map((p) => [String(p._id), p]));
    const byProduct = {};

    let totalRevenue = 0;
    let totalCost = 0;

    for (const o of completed) {
      for (const item of o.items || []) {
        const key = String(item.productId);
        const prod = productById.get(key);
        const rev = num(item.quantity) * num(item.unitPrice);
        const cost = num(item.quantity) * num(item.costPrice || prod?.costPrice || 0);
        totalRevenue += rev;
        totalCost += cost;

        byProduct[key] ??= {
          productId: key,
          name: item.productName || prod?.name || 'Product',
          category: prod?.category || 'General',
          revenue: 0,
          cost: 0,
          unitsSold: 0,
        };
        byProduct[key].revenue += rev;
        byProduct[key].cost += cost;
        byProduct[key].unitsSold += num(item.quantity);
      }
    }

    const grossProfit = totalRevenue - totalCost;
    const grossMargin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;

    const productBreakdown = Object.values(byProduct)
      .map((p) => {
        const profit = p.revenue - p.cost;
        const margin = p.revenue > 0 ? (profit / p.revenue) * 100 : 0;
        return { ...p, profit, margin: Number(margin.toFixed(1)) };
      })
      .sort((a, b) => b.profit - a.profit);

    res.json({
      totalRevenue,
      totalCost,
      grossProfit,
      grossMargin: Number(grossMargin.toFixed(1)),
      productBreakdown,
    });
  })
);

// Express API error middleware (including graceful Mongo offline handling)
app.use('/api', (err, req, res, next) => {
  if (
    err?.name === 'MongooseError' ||
    err?.name === 'MongoNetworkError' ||
    String(err?.message || '').includes('buffering timed out')
  ) {
    console.warn('[StockFlow] Database offline — fallback error handled:', err.message);
    return res.status(503).json({ message: 'Service temporarily unavailable (database offline)' });
  }
  console.error('[StockFlow API Error]', err);
  res.status(err.status || 500).json({ message: err.message || 'Internal server error' });
});

// Serve built Vite frontend + SPA fallback
const distDir = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.json({
      message: 'StockFlow API is running. Build the frontend with `npm run build` to serve the web UI.',
    });
  });
}

const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const PORT =
  (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : 0) ||
  Number(process.env.DEFAULT_APP_PORT) ||
  Number(process.env.PORT) ||
  5000;

async function start() {
  await store.connect();
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`StockFlow running at http://0.0.0.0:${PORT} (${store.mode})`);
  });
  server.on('error', (err) => {
    console.error(`Cannot start server on port ${PORT}: ${err.message}`);
    process.exit(1);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();

const crypto = require('crypto');
const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);

const genId = () => crypto.randomBytes(12).toString('hex');
const nowIso = () => new Date().toISOString();

const genericSchema = new mongoose.Schema({}, { strict: false, timestamps: true });
const getModel = (name) =>
  mongoose.models[name] || mongoose.model(name, genericSchema, name.toLowerCase() + 's');

const Models = {
  Product: getModel('Product'),
  Supplier: getModel('Supplier'),
  Order: getModel('Order'),
  PurchaseOrder: getModel('PurchaseOrder'),
  StockMovement: getModel('StockMovement'),
  Notification: getModel('Notification'),
  Batch: getModel('Batch'),
  User: getModel('User'),
};

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, original] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(original, 'hex'), Buffer.from(derived, 'hex'));
}

function computeBatchMeta(expiryDateStr) {
  const exp = new Date(expiryDateStr);
  if (Number.isNaN(exp.getTime())) {
    return { days: 0, status: 'Healthy' };
  }
  const diffDays = Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  const status = diffDays < 0 ? 'Expired' : diffDays <= 30 ? 'Expiring soon' : 'Healthy';
  return { days: diffDays, status };
}

function createSeedData() {
  const sup1 = genId();
  const sup2 = genId();
  const sup3 = genId();
  const sup4 = genId();

  const prod1 = genId();
  const prod2 = genId();
  const prod3 = genId();
  const prod4 = genId();
  const prod5 = genId();
  const prod6 = genId();

  const daysAgo = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const daysFromNow = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

  const suppliers = [
    {
      _id: sup1,
      name: 'Green Valley Foods',
      email: 'orders@greenvalleyfoods.in',
      phone: '+91 98201 44120',
      address: 'Plot 18, MIDC Taloja, Navi Mumbai',
      createdAt: daysAgo(90),
      updatedAt: daysAgo(5),
    },
    {
      _id: sup2,
      name: 'Deccan Roasters',
      email: 'supply@deccanroasters.in',
      phone: '+91 98450 21890',
      address: '42 Coffee Estate Rd, Chikmagalur',
      createdAt: daysAgo(85),
      updatedAt: daysAgo(3),
    },
    {
      _id: sup3,
      name: 'Botanica Labs',
      email: 'b2b@botanicalabs.co',
      phone: '+91 98114 77620',
      address: 'Sector 63, Noida',
      createdAt: daysAgo(70),
      updatedAt: daysAgo(2),
    },
    {
      _id: sup4,
      name: 'Hearth & Clay',
      email: 'dispatch@hearthclay.in',
      phone: '+91 97240 65110',
      address: 'Naroda Industrial Park, Ahmedabad',
      createdAt: daysAgo(60),
      updatedAt: daysAgo(1),
    },
  ];

  const products = [
    {
      _id: prod1,
      name: 'Organic Almond Milk',
      sku: 'DRK-204',
      category: 'Beverages',
      quantity: 84,
      reorderLevel: 30,
      unitPrice: 240,
      costPrice: 150,
      supplierId: sup1,
      createdAt: daysAgo(60),
      updatedAt: daysAgo(0),
    },
    {
      _id: prod2,
      name: 'Arabica Coffee Beans',
      sku: 'GRC-091',
      category: 'Grocery',
      quantity: 210,
      reorderLevel: 50,
      unitPrice: 680,
      costPrice: 415,
      supplierId: sup2,
      createdAt: daysAgo(55),
      updatedAt: daysAgo(1),
    },
    {
      _id: prod3,
      name: 'Daily Face Moisturizer',
      sku: 'BEA-032',
      category: 'Beauty',
      quantity: 126,
      reorderLevel: 40,
      unitPrice: 520,
      costPrice: 348,
      supplierId: sup3,
      createdAt: daysAgo(45),
      updatedAt: daysAgo(1),
    },
    {
      _id: prod4,
      name: 'Ceramic Coffee Mug',
      sku: 'KIT-118',
      category: 'Home',
      quantity: 42,
      reorderLevel: 25,
      unitPrice: 380,
      costPrice: 190,
      supplierId: sup4,
      createdAt: daysAgo(40),
      updatedAt: daysAgo(0),
    },
    {
      _id: prod5,
      name: 'Vitamin C Serum',
      sku: 'BEA-056',
      category: 'Beauty',
      quantity: 12,
      reorderLevel: 20,
      unitPrice: 890,
      costPrice: 490,
      supplierId: sup3,
      createdAt: daysAgo(35),
      updatedAt: daysAgo(0),
    },
    {
      _id: prod6,
      name: 'Cold Pressed Olive Oil',
      sku: 'GRC-112',
      category: 'Grocery',
      quantity: 18,
      reorderLevel: 25,
      unitPrice: 750,
      costPrice: 460,
      supplierId: sup1,
      createdAt: daysAgo(30),
      updatedAt: daysAgo(0),
    },
  ];

  const orders = [
    {
      _id: genId(),
      orderCode: 'ORD-8830',
      customer: 'Aarav Mehta',
      items: [{ productId: prod1, productName: 'Organic Almond Milk', quantity: 14, unitPrice: 240, costPrice: 150 }],
      total: 3360,
      status: 'Pending',
      createdAt: daysAgo(0),
      updatedAt: daysAgo(0),
    },
    {
      _id: genId(),
      orderCode: 'ORD-8829',
      customer: 'Neha Kapoor',
      items: [{ productId: prod2, productName: 'Arabica Coffee Beans', quantity: 10, unitPrice: 680, costPrice: 415 }],
      total: 6800,
      status: 'Processing',
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      _id: genId(),
      orderCode: 'ORD-8821',
      customer: 'FreshCart Retail',
      items: [
        { productId: prod1, productName: 'Organic Almond Milk', quantity: 518, unitPrice: 240, costPrice: 150 },
        { productId: prod3, productName: 'Daily Face Moisturizer', quantity: 165, unitPrice: 520, costPrice: 348 },
      ],
      total: 518 * 240 + 165 * 520,
      status: 'Completed',
      createdAt: daysAgo(2),
      updatedAt: daysAgo(2),
    },
    {
      _id: genId(),
      orderCode: 'ORD-8814',
      customer: 'Urban Pantry Co.',
      items: [
        { productId: prod2, productName: 'Arabica Coffee Beans', quantity: 144, unitPrice: 680, costPrice: 415 },
        { productId: prod4, productName: 'Ceramic Coffee Mug', quantity: 112, unitPrice: 380, costPrice: 190 },
      ],
      total: 144 * 680 + 112 * 380,
      status: 'Completed',
      createdAt: daysAgo(8),
      updatedAt: daysAgo(8),
    },
    {
      _id: genId(),
      orderCode: 'ORD-8802',
      customer: 'Aura Wellness Studio',
      items: [
        { productId: prod5, productName: 'Vitamin C Serum', quantity: 42, unitPrice: 890, costPrice: 490 },
        { productId: prod6, productName: 'Cold Pressed Olive Oil', quantity: 36, unitPrice: 750, costPrice: 460 },
      ],
      total: 42 * 890 + 36 * 750,
      status: 'Completed',
      createdAt: daysAgo(14),
      updatedAt: daysAgo(14),
    },
  ];

  const purchaseOrders = [
    {
      _id: genId(),
      poCode: 'PO-2102',
      supplierId: sup3,
      items: [{ productId: prod5, quantity: 120 }],
      status: 'Ordered',
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      _id: genId(),
      poCode: 'PO-2094',
      supplierId: sup1,
      items: [{ productId: prod1, quantity: 60 }],
      status: 'Ordered',
      createdAt: daysAgo(6),
      updatedAt: daysAgo(6),
    },
    {
      _id: genId(),
      poCode: 'PO-2088',
      supplierId: sup4,
      items: [{ productId: prod4, quantity: 24 }],
      status: 'Received',
      createdAt: daysAgo(10),
      updatedAt: daysAgo(2),
    },
  ];

  const stockMovements = [
    {
      _id: genId(),
      movementCode: 'MOV-1048',
      productId: prod1,
      productName: 'Organic Almond Milk',
      sku: 'DRK-204',
      change: -50,
      expected: -8,
      reason: 'No matching order',
      severity: 'Critical',
      status: 'Investigating',
      createdAt: daysAgo(0),
      updatedAt: daysAgo(0),
    },
    {
      _id: genId(),
      movementCode: 'MOV-1047',
      productId: prod4,
      productName: 'Ceramic Coffee Mug',
      sku: 'KIT-118',
      change: 24,
      expected: 24,
      reason: 'Purchase receipt',
      severity: 'Normal',
      status: 'Verified',
      createdAt: daysAgo(0),
      updatedAt: daysAgo(0),
    },
    {
      _id: genId(),
      movementCode: 'MOV-1046',
      productId: prod3,
      productName: 'Daily Face Moisturizer',
      sku: 'BEA-032',
      change: -18,
      expected: -18,
      reason: 'Order #ORD-8821',
      severity: 'Normal',
      status: 'Verified',
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
    {
      _id: genId(),
      movementCode: 'MOV-1045',
      productId: prod2,
      productName: 'Arabica Coffee Beans',
      sku: 'GRC-091',
      change: -32,
      expected: -12,
      reason: 'Quantity mismatch',
      severity: 'High',
      status: 'Pending review',
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
  ];

  const batches = [
    {
      _id: genId(),
      batch: 'BTH-2026-041',
      productId: prod1,
      product: 'Organic Almond Milk',
      sku: 'DRK-204',
      quantity: 84,
      manufactured: '2026-08-12',
      expiry: daysFromNow(7),
      createdAt: daysAgo(30),
      updatedAt: daysAgo(0),
    },
    {
      _id: genId(),
      batch: 'BTH-2026-038',
      productId: prod3,
      product: 'Daily Face Moisturizer',
      sku: 'BEA-032',
      quantity: 126,
      manufactured: '2026-07-20',
      expiry: daysFromNow(14),
      createdAt: daysAgo(35),
      updatedAt: daysAgo(0),
    },
    {
      _id: genId(),
      batch: 'BTH-2026-029',
      productId: prod2,
      product: 'Arabica Coffee Beans',
      sku: 'GRC-091',
      quantity: 210,
      manufactured: '2026-09-10',
      expiry: daysFromNow(89),
      createdAt: daysAgo(20),
      updatedAt: daysAgo(0),
    },
    {
      _id: genId(),
      batch: 'BTH-2026-022',
      productId: prod5,
      product: 'Vitamin C Serum',
      sku: 'BEA-056',
      quantity: 0,
      manufactured: '2026-01-01',
      expiry: daysFromNow(-6),
      createdAt: daysAgo(90),
      updatedAt: daysAgo(6),
    },
  ];

  const notifications = [
    {
      _id: genId(),
      type: 'anomaly',
      title: 'Unusual stock movement detected',
      message: '50 units of Organic Almond Milk changed without a matching order.',
      read: false,
      createdAt: new Date(Date.now() - 10 * 60000).toISOString(),
      updatedAt: new Date(Date.now() - 10 * 60000).toISOString(),
    },
    {
      _id: genId(),
      type: 'expiry',
      title: 'Batch nearing expiry',
      message: 'Batch BTH-2026-041 expires in 7 days. 84 units remaining.',
      read: false,
      createdAt: new Date(Date.now() - 32 * 60000).toISOString(),
      updatedAt: new Date(Date.now() - 32 * 60000).toISOString(),
    },
    {
      _id: genId(),
      type: 'delivery',
      title: 'Supplier delivery delayed',
      message: 'Green Valley Foods · PO-2094 is 2 days overdue.',
      read: false,
      createdAt: new Date(Date.now() - 60 * 60000).toISOString(),
      updatedAt: new Date(Date.now() - 60 * 60000).toISOString(),
    },
    {
      _id: genId(),
      type: 'order',
      title: 'Customer order awaiting processing',
      message: 'Order ORD-8830 has been pending for 18 hours.',
      read: true,
      createdAt: new Date(Date.now() - 3 * 3600000).toISOString(),
      updatedAt: new Date(Date.now() - 3 * 3600000).toISOString(),
    },
    {
      _id: genId(),
      type: 'approval',
      title: 'Purchase order awaiting approval',
      message: 'PO-2102 · 120 units · ₹58,800 estimated value.',
      read: true,
      createdAt: daysAgo(1),
      updatedAt: daysAgo(1),
    },
  ];

  const users = [
    {
      _id: genId(),
      name: 'Aditi Sharma',
      email: 'admin@stockflow.app',
      role: 'Workspace Admin',
      passwordHash: hashPassword('admin123'),
      createdAt: daysAgo(90),
      updatedAt: daysAgo(0),
    },
  ];

  return {
    Product: products,
    Supplier: suppliers,
    Order: orders,
    PurchaseOrder: purchaseOrders,
    StockMovement: stockMovements,
    Notification: notifications,
    Batch: batches,
    User: users,
  };
}

class StockFlowStore {
  constructor() {
    this.mode = 'in-memory';
    this.memory = createSeedData();
  }

  async connect() {
    const uri = process.env.MONGO_URI;
    if (!uri) {
      this.mode = 'in-memory';
      console.log('[StockFlow] MONGO_URI not set — running with pre-seeded in-memory database');
      return;
    }
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 1500 });
      this.mode = 'mongodb';
      console.log('[StockFlow] MongoDB connected');
      await this.seedMongoIfEmpty();
    } catch (err) {
      this.mode = 'in-memory';
      console.warn('[StockFlow] MongoDB unreachable — using pre-seeded in-memory database:', err.message);
    }
  }

  isMongo() {
    return this.mode === 'mongodb' && mongoose.connection.readyState === 1;
  }

  async seedMongoIfEmpty() {
    if (!this.isMongo()) return;
    const count = await Models.Product.countDocuments();
    if (count > 0) return;
    const seed = createSeedData();
    for (const [name, docs] of Object.entries(seed)) {
      if (docs.length) {
        await Models[name].insertMany(docs.map((d) => ({ ...d, _id: new mongoose.Types.ObjectId(d._id) })));
      }
    }
    console.log('[StockFlow] Seeded initial records into MongoDB');
  }

  normalize(doc) {
    if (!doc) return null;
    const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
    if (obj._id) obj._id = String(obj._id);
    if (obj.supplierId) obj.supplierId = String(obj.supplierId);
    if (obj.productId) obj.productId = String(obj.productId);
    if (Array.isArray(obj.items)) {
      obj.items = obj.items.map((item) => ({
        ...item,
        productId: item.productId ? String(item.productId) : item.productId,
      }));
    }
    return obj;
  }

  async list(collection, { sort = { createdAt: -1 }, limit } = {}) {
    if (this.isMongo()) {
      let q = Models[collection].find().sort(sort);
      if (limit) q = q.limit(limit);
      const rows = await q.lean();
      return rows.map((r) => this.normalize(r));
    }
    const items = [...(this.memory[collection] || [])];
    const [[sortKey, sortDir]] = Object.entries(sort);
    items.sort((a, b) => {
      const av = a[sortKey] ?? '';
      const bv = b[sortKey] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 1 ? av - bv : bv - av;
      }
      return sortDir === 1
        ? String(av).localeCompare(String(bv))
        : String(bv).localeCompare(String(av));
    });
    return limit ? items.slice(0, limit).map((r) => this.normalize(r)) : items.map((r) => this.normalize(r));
  }

  async getById(collection, id) {
    if (!id) return null;
    if (this.isMongo()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await Models[collection].findById(id).lean();
      return this.normalize(doc);
    }
    const found = (this.memory[collection] || []).find((x) => String(x._id) === String(id));
    return this.normalize(found);
  }

  async findOne(collection, predicate) {
    const rows = await this.list(collection);
    return rows.find(predicate) || null;
  }

  async create(collection, data) {
    const ts = nowIso();
    if (this.isMongo()) {
      const created = await Models[collection].create(data);
      return this.normalize(created);
    }
    const record = {
      _id: genId(),
      ...data,
      createdAt: data.createdAt || ts,
      updatedAt: data.updatedAt || ts,
    };
    this.memory[collection].unshift(record);
    return this.normalize(record);
  }

  async updateById(collection, id, patch) {
    if (this.isMongo()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const updated = await Models[collection]
        .findByIdAndUpdate(id, { $set: patch }, { new: true, runValidators: true })
        .lean();
      return this.normalize(updated);
    }
    const list = this.memory[collection] || [];
    const idx = list.findIndex((x) => String(x._id) === String(id));
    if (idx === -1) return null;
    const cleanPatch = { ...patch };
    delete cleanPatch._id;
    list[idx] = { ...list[idx], ...cleanPatch, updatedAt: nowIso() };
    return this.normalize(list[idx]);
  }

  async deleteById(collection, id) {
    if (this.isMongo()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return false;
      const res = await Models[collection].findByIdAndDelete(id);
      return Boolean(res);
    }
    const list = this.memory[collection] || [];
    const idx = list.findIndex((x) => String(x._id) === String(id));
    if (idx === -1) return false;
    list.splice(idx, 1);
    return true;
  }

  async updateMany(collection, predicate, patch) {
    if (this.isMongo()) {
      const rows = await this.list(collection);
      for (const row of rows) {
        if (predicate(row)) {
          await Models[collection].findByIdAndUpdate(row._id, { $set: patch });
        }
      }
      return;
    }
    const list = this.memory[collection] || [];
    for (let i = 0; i < list.length; i += 1) {
      if (predicate(list[i])) {
        list[i] = { ...list[i], ...patch, updatedAt: nowIso() };
      }
    }
  }
}

module.exports = {
  store: new StockFlowStore(),
  hashPassword,
  verifyPassword,
  computeBatchMeta,
};

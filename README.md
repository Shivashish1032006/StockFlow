# StockFlow

MERN inventory and supply-chain management application.

## Requirements
- Node.js 18+
- MongoDB Community Server running locally, or a MongoDB Atlas database

## Setup

### Backend
```powershell
cd backend
npm install
Copy-Item .env.example .env
```
Edit `backend/.env`:
```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/stockflow
CLIENT_URL=http://localhost:5173
```
Start MongoDB, then run:
```powershell
npm run dev
```

### Frontend (open a second terminal)
```powershell
cd frontend
npm install
npm run dev
```
Open the Vite URL printed in the terminal (normally http://localhost:5173).

If port 5000 is already in use, stop the other backend terminal with Ctrl+C or change PORT in backend/.env. If you change the port, set VITE_API_URL in frontend/.env to `http://localhost:YOUR_PORT/api`.

## Added modules
- Inventory: product CRUD, product search, manual stock adjustments, reorder thresholds.
- Suppliers: supplier CRUD and purchase-order history.
- Customer orders: create, process, complete, and cancel. Processing deducts inventory; cancelling a processing order restores it.
- Purchase orders: create supplier orders and mark deliveries received (received quantities increase inventory).
- Low stock: live list of products at/below reorder level; alerts are written to Notifications when stock is created/adjusted/deducted and is low.
- Sales forecasting: 30-day demand estimate based on completed orders currently recorded in the database. It is a simple baseline, not a statistical/seasonal forecast; it needs completed sales data.

## Notes
- The app uses MongoDB. The backend exits with a clear error if MONGO_URI is missing or MongoDB cannot be reached.
- Existing demo authentication and the original anomaly, batch, notification, and profit-analysis screens remain separate from these added modules. The new API routes are not protected by authentication; add JWT middleware and role-based authorization before deployment.
- For reliable production inventory accounting, use MongoDB transactions for multi-product order and delivery operations, and add automated tests, validation, and audit controls.

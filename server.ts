import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("pos.db");

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    initial_cash REAL NOT NULL,
    start_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    end_time DATETIME,
    status TEXT DEFAULT 'active'
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price REAL NOT NULL,
    category TEXT,
    is_active INTEGER DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT,
    session_id INTEGER,
    total REAL NOT NULL,
    discount_amount REAL DEFAULT 0,
    amount_received REAL DEFAULT 0,
    change_amount REAL DEFAULT 0,
    payment_method TEXT,
    customer_name TEXT,
    is_courtesy INTEGER DEFAULT 0,
    status TEXT DEFAULT 'completed',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(session_id) REFERENCES sessions(id)
  );

  CREATE TABLE IF NOT EXISTS tabs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER,
    customer_name TEXT NOT NULL,
    status TEXT DEFAULT 'open',
    payment_method TEXT,
    final_total REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(session_id) REFERENCES sessions(id)
  );

  CREATE TABLE IF NOT EXISTS tab_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tab_id INTEGER,
    product_id INTEGER,
    quantity INTEGER,
    price REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(tab_id) REFERENCES tabs(id),
    FOREIGN KEY(product_id) REFERENCES products(id)
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    product_id INTEGER,
    quantity INTEGER,
    price REAL,
    refunded_quantity INTEGER DEFAULT 0,
    FOREIGN KEY(order_id) REFERENCES orders(id),
    FOREIGN KEY(product_id) REFERENCES products(id)
  );

  CREATE TABLE IF NOT EXISTS refunds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    amount REAL NOT NULL,
    payment_method TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(order_id) REFERENCES orders(id)
  );
`);

// Migration: Ensure columns exist (SQLite doesn't support IF NOT EXISTS for ADD COLUMN in older versions, 
// but better-sqlite3 handles errors gracefully if we wrap them)
const ensureColumn = (table: string, column: string, type: string) => {
  try {
    db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`).run();
  } catch (e) {
    // Column probably already exists
  }
};

ensureColumn('products', 'category', 'TEXT');
ensureColumn('products', 'is_active', "INTEGER DEFAULT 1");
ensureColumn('order_items', 'refunded_quantity', 'INTEGER DEFAULT 0');
ensureColumn('orders', 'order_code', 'TEXT');
ensureColumn('orders', 'discount_amount', 'REAL DEFAULT 0');
ensureColumn('orders', 'amount_received', 'REAL DEFAULT 0');
ensureColumn('orders', 'change_amount', 'REAL DEFAULT 0');
ensureColumn('orders', 'customer_name', 'TEXT');
ensureColumn('orders', 'is_courtesy', 'INTEGER DEFAULT 0');
ensureColumn('tabs', 'payment_method', 'TEXT');
ensureColumn('tabs', 'final_total', 'REAL');

// Migration: Remove UNIQUE constraint from tabs if it exists
try {
  const tableInfo = db.prepare("PRAGMA table_info(tabs)").all();
  const hasUnique = db.prepare("SELECT count(*) as count FROM sqlite_master WHERE type='index' AND tbl_name='tabs' AND name LIKE 'sqlite_autoindex_tabs%'").get() as { count: number };
  
  if (hasUnique.count > 0) {
    // We need to recreate the table to remove UNIQUE constraint in SQLite
    db.transaction(() => {
      db.exec(`
        CREATE TABLE tabs_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id INTEGER,
          customer_name TEXT NOT NULL,
          status TEXT DEFAULT 'open',
          payment_method TEXT,
          final_total REAL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(session_id) REFERENCES sessions(id)
        );
        INSERT INTO tabs_new (id, session_id, customer_name, status, created_at)
        SELECT id, session_id, customer_name, status, created_at FROM tabs;
        DROP TABLE tabs;
        ALTER TABLE tabs_new RENAME TO tabs;
      `);
    })();
  }
} catch (e) {
  console.error("Migration failed", e);
}

const generateOrderCode = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let i = 0; i < 5; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/session/active", (req, res) => {
    const session = db.prepare("SELECT * FROM sessions WHERE status = 'active' ORDER BY id DESC LIMIT 1").get();
    res.json(session || null);
  });

  app.post("/api/session/open", (req, res) => {
    const { initial_cash, flavors } = req.body;
    
    const transaction = db.transaction(() => {
      // Close any existing active sessions
      db.prepare("UPDATE sessions SET status = 'closed', end_time = CURRENT_TIMESTAMP WHERE status = 'active'").run();
      
      // Create new session
      const sessionInfo = db.prepare("INSERT INTO sessions (initial_cash) VALUES (?)").run(initial_cash);
      const sessionId = sessionInfo.lastInsertRowid;

      // Reset all products to inactive
      db.prepare("UPDATE products SET is_active = 0").run();

      // Add/Update flavors
      for (const flavor of flavors) {
        const existing = db.prepare("SELECT id FROM products WHERE name = ?").get(flavor.name) as { id: number } | undefined;
        if (existing) {
          db.prepare("UPDATE products SET is_active = 1, price = ? WHERE id = ?").run(flavor.price || 15, existing.id);
        } else {
          db.prepare("INSERT INTO products (name, price, category, is_active) VALUES (?, ?, ?, 1)").run(flavor.name, flavor.price || 15, 'Chopp');
        }
      }
      return sessionId;
    });

    try {
      const sessionId = transaction();
      res.json({ success: true, sessionId });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  app.post("/api/session/close", (req, res) => {
    const { id } = req.body;
    try {
      db.prepare("UPDATE sessions SET status = 'closed', end_time = CURRENT_TIMESTAMP WHERE id = ?").run(id);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  app.get("/api/session/report/:id", (req, res) => {
    const sessionId = Number(req.params.id);
    
    try {
      let session;
      if (isNaN(sessionId) || sessionId === 0) {
        session = db.prepare("SELECT * FROM sessions ORDER BY id DESC LIMIT 1").get() as any;
      } else {
        session = db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId) as any;
      }

      if (!session) return res.status(404).json({ error: "Sessão não encontrada" });
      const actualSessionId = session.id;

      // Sales by Flavor - Using COALESCE to handle NULLs and ensuring we only get items for THIS session
      const salesByFlavor = db.prepare(`
        SELECT p.name, 
               CAST(SUM(oi.quantity - COALESCE(oi.refunded_quantity, 0)) AS INTEGER) as total_qty, 
               CAST(SUM((oi.quantity - COALESCE(oi.refunded_quantity, 0)) * oi.price) AS REAL) as total_value
        FROM order_items oi
        JOIN orders o ON oi.order_id = o.id
        JOIN products p ON oi.product_id = p.id
        WHERE o.session_id = ? AND o.status != 'refunded'
        GROUP BY p.id
      `).all(actualSessionId);

      // Payment Methods (Orders)
      const paymentMethods = db.prepare(`
        SELECT payment_method, CAST(SUM(total) AS REAL) as total
        FROM orders
        WHERE session_id = ? AND status != 'refunded'
        GROUP BY payment_method
      `).all(actualSessionId);

      // Refunds
      const refunds = db.prepare(`
        SELECT payment_method, CAST(SUM(amount) AS REAL) as total
        FROM refunds r
        JOIN orders o ON r.order_id = o.id
        WHERE o.session_id = ?
        GROUP BY r.payment_method
      `).all(actualSessionId);

      // Courtesy Items
      const courtesyCount = db.prepare(`
        SELECT CAST(COALESCE(SUM(oi.quantity), 0) AS INTEGER) as total
        FROM order_items oi
        JOIN orders o ON oi.order_id = o.id
        WHERE o.session_id = ? AND o.is_courtesy = 1
      `).get(actualSessionId) as { total: number };

      // Discounts
      const discounts = db.prepare(`
        SELECT CAST(COALESCE(SUM(discount_amount), 0) AS REAL) as total
        FROM orders
        WHERE session_id = ?
      `).get(actualSessionId) as { total: number };

      // Original Value (Total + Discounts)
      const originalValue = db.prepare(`
        SELECT CAST(COALESCE(SUM(total + discount_amount), 0) AS REAL) as total
        FROM orders
        WHERE session_id = ? AND is_courtesy = 0
      `).get(actualSessionId) as { total: number };

      res.json({
        session,
        salesByFlavor: salesByFlavor || [],
        paymentMethods: paymentMethods || [],
        refunds: refunds || [],
        courtesyCount: courtesyCount?.total || 0,
        discounts: discounts?.total || 0,
        originalValue: originalValue?.total || 0
      });
    } catch (error) {
      console.error("Report API Error:", error);
      res.status(500).json({ error: (error as Error).message });
    }
  });

  app.get("/api/products", (req, res) => {
    const products = db.prepare("SELECT * FROM products WHERE is_active = 1").all();
    res.json(products);
  });

  app.get("/api/orders/search/:code", (req, res) => {
    const code = req.params.code.toUpperCase();
    const order = db.prepare("SELECT * FROM orders WHERE order_code = ?").get(code) as any;
    
    if (!order) {
      return res.status(404).json({ error: "Venda não encontrada" });
    }

    const items = db.prepare(`
      SELECT oi.*, p.name 
      FROM order_items oi 
      JOIN products p ON oi.product_id = p.id 
      WHERE oi.order_id = ?
    `).all(order.id);

    res.json({ ...order, items });
  });

  app.post("/api/refunds", (req, res) => {
    const { order_id, amount, payment_method, items } = req.body;

    const transaction = db.transaction(() => {
      // Create refund record
      const refundInfo = db.prepare(`
        INSERT INTO refunds (order_id, amount, payment_method) 
        VALUES (?, ?, ?)
      `).run(order_id, amount, payment_method);

      // Update order items refunded quantity
      for (const item of items) {
        db.prepare(`
          UPDATE order_items 
          SET refunded_quantity = refunded_quantity + ? 
          WHERE order_id = ? AND product_id = ?
        `).run(item.quantity, order_id, item.product_id);
      }

      // Check if order is fully refunded
      const totalItems = db.prepare("SELECT SUM(quantity) as total FROM order_items WHERE order_id = ?").get(order_id) as { total: number };
      const totalRefunded = db.prepare("SELECT SUM(refunded_quantity) as total FROM order_items WHERE order_id = ?").get(order_id) as { total: number };

      if (totalRefunded.total >= totalItems.total) {
        db.prepare("UPDATE orders SET status = 'refunded' WHERE id = ?").run(order_id);
      } else {
        db.prepare("UPDATE orders SET status = 'partially_refunded' WHERE id = ?").run(order_id);
      }

      return refundInfo.lastInsertRowid;
    });

    try {
      const refundId = transaction();
      res.json({ success: true, refundId });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  app.post("/api/orders", (req, res) => {
    const { items, total, payment_method, discount_amount, amount_received, change_amount, is_courtesy, customer_name } = req.body;
    const activeSession = db.prepare("SELECT id FROM sessions WHERE status = 'active' LIMIT 1").get() as { id: number } | undefined;
    
    if (!activeSession) {
      return res.status(400).json({ error: "No active session" });
    }

    const transaction = db.transaction(() => {
      const orderCode = generateOrderCode();
      const orderInfo = db.prepare(`
        INSERT INTO orders (session_id, order_code, total, discount_amount, amount_received, change_amount, payment_method, customer_name, is_courtesy) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(activeSession.id, orderCode, total, discount_amount || 0, amount_received || 0, change_amount || 0, payment_method, customer_name, is_courtesy ? 1 : 0);
      
      const orderId = orderInfo.lastInsertRowid;

      for (const item of items) {
        db.prepare(
          "INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)"
        ).run(orderId, item.product_id, item.quantity, item.price);
      }
      return { orderId, orderCode };
    });

    try {
      const { orderId, orderCode } = transaction();
      res.json({ success: true, orderId, orderCode });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  // Tabs API
  app.get("/api/tabs", (req, res) => {
    const tabs = db.prepare("SELECT * FROM tabs ORDER BY status DESC, created_at DESC").all();
    res.json(tabs);
  });

  app.get("/api/tabs/:id/items", (req, res) => {
    const items = db.prepare(`
      SELECT ti.*, p.name 
      FROM tab_items ti 
      JOIN products p ON ti.product_id = p.id 
      WHERE ti.tab_id = ?
    `).all(req.params.id);
    res.json(items);
  });

  app.post("/api/tabs/add", (req, res) => {
    const { customer_name, items } = req.body;
    const activeSession = db.prepare("SELECT id FROM sessions WHERE status = 'active' LIMIT 1").get() as { id: number } | undefined;
    
    if (!activeSession) {
      return res.status(400).json({ error: "No active session" });
    }

    const transaction = db.transaction(() => {
      let tab = db.prepare("SELECT id FROM tabs WHERE customer_name = ? AND status = 'open'").get(customer_name) as { id: number } | undefined;
      
      if (!tab) {
        const tabInfo = db.prepare("INSERT INTO tabs (session_id, customer_name) VALUES (?, ?)").run(activeSession.id, customer_name);
        tab = { id: Number(tabInfo.lastInsertRowid) };
      }

      for (const item of items) {
        db.prepare(
          "INSERT INTO tab_items (tab_id, product_id, quantity, price) VALUES (?, ?, ?, ?)"
        ).run(tab.id, item.product_id, item.quantity, item.price);
      }
      return tab.id;
    });

    try {
      const tabId = transaction();
      res.json({ success: true, tabId });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  app.post("/api/tabs/close", (req, res) => {
    const { tab_id, payment_method, total, discount_amount, amount_received, change_amount } = req.body;
    const activeSession = db.prepare("SELECT id FROM sessions WHERE status = 'active' LIMIT 1").get() as { id: number } | undefined;

    const transaction = db.transaction(() => {
      const tab = db.prepare("SELECT * FROM tabs WHERE id = ?").get(tab_id) as { customer_name: string } | undefined;
      const items = db.prepare("SELECT * FROM tab_items WHERE tab_id = ?").all(tab_id) as any[];
      const orderCode = generateOrderCode();

      const orderInfo = db.prepare(`
        INSERT INTO orders (session_id, order_code, total, discount_amount, amount_received, change_amount, payment_method, customer_name, is_courtesy) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(activeSession?.id, orderCode, total, discount_amount || 0, amount_received || 0, change_amount || 0, payment_method, tab?.customer_name, payment_method === 'Cortesia' ? 1 : 0);
      
      const orderId = orderInfo.lastInsertRowid;

      for (const item of items) {
        db.prepare(
          "INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)"
        ).run(orderId, item.product_id, item.quantity, item.price);
      }

      db.prepare("UPDATE tabs SET status = 'closed', payment_method = ?, final_total = ? WHERE id = ?").run(payment_method, total, tab_id);
      return { orderId, orderCode };
    });

    try {
      const { orderId, orderCode } = transaction();
      res.json({ success: true, orderId, orderCode });
    } catch (error) {
      res.status(500).json({ error: (error as Error).message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

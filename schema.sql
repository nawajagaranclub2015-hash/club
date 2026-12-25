PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS admins (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
 password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS settings (
 key TEXT PRIMARY KEY, value TEXT NOT NULL
);
INSERT OR IGNORE INTO settings(key,value) VALUES
 ('club_name','আমার ক্লাব'),('monthly_fee','200'),('late_fee','20'),('due_day','15'),('currency','INR');
CREATE TABLE IF NOT EXISTS members (
 id INTEGER PRIMARY KEY AUTOINCREMENT, member_code TEXT UNIQUE,
 full_name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, address TEXT,
 status TEXT NOT NULL DEFAULT 'pending', applied_at TEXT DEFAULT CURRENT_TIMESTAMP,
 approved_at TEXT, password_hash TEXT, salt TEXT
);
CREATE TABLE IF NOT EXISTS dues (
 id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL,
 period TEXT NOT NULL, amount INTEGER NOT NULL, late_fee INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'unpaid', paid_at TEXT, payment_ref TEXT,
 UNIQUE(member_id,period), FOREIGN KEY(member_id) REFERENCES members(id)
);
CREATE TABLE IF NOT EXISTS transactions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK(kind IN ('income','expense')),
 category TEXT NOT NULL, description TEXT, amount INTEGER NOT NULL CHECK(amount > 0),
 txn_date TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, action TEXT NOT NULL,
 details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_members_status ON members(status);
CREATE INDEX IF NOT EXISTS idx_dues_period ON dues(period);
CREATE INDEX IF NOT EXISTS idx_txn_date ON transactions(txn_date);

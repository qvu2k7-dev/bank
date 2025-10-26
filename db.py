import os
import sqlite3
import time
from typing import Optional, List, Dict


def db_path():
    env = os.environ.get('BANK_DB')
    if env:
        return env
    return os.path.join(os.path.dirname(__file__), 'bank.db')


def get_conn():
    path = db_path()
    # allow URI style for shared memory if tests want it
    uri = path.startswith('file:')
    conn = sqlite3.connect(path, check_same_thread=False, isolation_level=None, uri=uri)
    conn.row_factory = sqlite3.Row
    return conn


def create_user(username: str, password_hash: str) -> int:
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute('INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)',
                   (username, password_hash, int(time.time())))
        user_id = cur.lastrowid
        conn.commit()
        return user_id
    except sqlite3.IntegrityError:
        raise ValueError('username already exists')
    finally:
        conn.close()


def get_user_by_username(username: str) -> Optional[Dict]:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('SELECT id, username, password_hash FROM users WHERE username = ?', (username,))
    row = cur.fetchone()
    conn.close()
    if row:
        return dict(row)
    return None


def get_user_accounts(user_id: int) -> List[Dict]:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('SELECT id, name, balance FROM accounts WHERE user_id = ?', (user_id,))
    rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]


def init_db():
    conn = get_conn()
    cur = conn.cursor()
    cur.executescript('''
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        balance INTEGER NOT NULL DEFAULT 0,
        user_id INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id INTEGER NOT NULL,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        ts INTEGER NOT NULL,
        note TEXT,
        related_account INTEGER,
        FOREIGN KEY (account_id) REFERENCES accounts(id)
    );
    ''')
    conn.commit()
    conn.close()


def create_account(name: str, user_id: int, initial_cents: int = 0) -> int:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('INSERT INTO accounts (name, user_id, balance) VALUES (?, ?, ?)',
                (name, user_id, int(initial_cents)))
    acc_id = cur.lastrowid
    if initial_cents:
        cur.execute('INSERT INTO transactions (account_id, type, amount, ts, note) VALUES (?, ?, ?, ?, ?)',
                    (acc_id, 'deposit', int(initial_cents), int(time.time()), 'initial'))
    conn.commit()
    conn.close()
    return acc_id


def get_account(account_id: int) -> Optional[Dict]:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('SELECT id, name, balance, user_id FROM accounts WHERE id = ?', (account_id,))
    row = cur.fetchone()
    conn.close()
    if row:
        return {'id': row['id'], 'name': row['name'], 'balance': row['balance'], 'user_id': row['user_id']}
    return None


def check_account_ownership(account_id: int, user_id: int) -> bool:
    """Verify that the account belongs to the user."""
    account = get_account(account_id)
    return account is not None and account['user_id'] == user_id


def list_transactions(account_id: int, limit: int = 10, offset: int = 0) -> List[Dict]:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('''
        SELECT id, account_id, type, amount, ts, note, related_account
        FROM transactions
        WHERE account_id = ?
        ORDER BY id DESC
        LIMIT ? OFFSET ?
    ''', (account_id, limit, offset))
    rows = cur.fetchall()
    conn.close()
    return [dict(r) for r in rows]


def count_transactions(account_id: int) -> int:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute('SELECT COUNT(*) as count FROM transactions WHERE account_id = ?', (account_id,))
    result = cur.fetchone()
    conn.close()
    return result['count'] if result else 0


def deposit(account_id: int, amount_cents: int, note: Optional[str] = None) -> int:
    if amount_cents <= 0:
        raise ValueError('amount must be positive')
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute('BEGIN')
        cur.execute('SELECT balance FROM accounts WHERE id = ? FOR UPDATE', (account_id,))
    except sqlite3.OperationalError:
        # sqlite doesn't support FOR UPDATE; just select
        cur.execute('SELECT balance FROM accounts WHERE id = ?', (account_id,))
    row = cur.fetchone()
    if not row:
        conn.rollback()
        conn.close()
        raise ValueError('account not found')
    new_balance = row['balance'] + int(amount_cents)
    cur.execute('UPDATE accounts SET balance = ? WHERE id = ?', (new_balance, account_id))
    cur.execute('INSERT INTO transactions (account_id, type, amount, ts, note) VALUES (?, ?, ?, ?, ?)',
                (account_id, 'deposit', int(amount_cents), int(time.time()), note))
    conn.commit()
    tx_id = cur.lastrowid
    conn.close()
    return tx_id


def withdraw(account_id: int, amount_cents: int, note: Optional[str] = None) -> int:
    if amount_cents <= 0:
        raise ValueError('amount must be positive')
    conn = get_conn()
    cur = conn.cursor()
    try:
        cur.execute('BEGIN')
        cur.execute('SELECT balance FROM accounts WHERE id = ? FOR UPDATE', (account_id,))
    except sqlite3.OperationalError:
        cur.execute('SELECT balance FROM accounts WHERE id = ?', (account_id,))
    row = cur.fetchone()
    if not row:
        conn.rollback()
        conn.close()
        raise ValueError('account not found')
    if row['balance'] < amount_cents:
        conn.rollback()
        conn.close()
        raise ValueError('insufficient funds')
    new_balance = row['balance'] - int(amount_cents)
    cur.execute('UPDATE accounts SET balance = ? WHERE id = ?', (new_balance, account_id))
    cur.execute('INSERT INTO transactions (account_id, type, amount, ts, note) VALUES (?, ?, ?, ?, ?)',
                (account_id, 'withdraw', int(amount_cents), int(time.time()), note))
    conn.commit()
    tx_id = cur.lastrowid
    conn.close()
    return tx_id


def transfer(from_account: int, to_account: int, amount_cents: int):
    if amount_cents <= 0:
        raise ValueError('amount must be positive')
    conn = get_conn()
    cur = conn.cursor()
    # Do an atomic transfer
    try:
        cur.execute('BEGIN')
        # read balances
        cur.execute('SELECT id, balance FROM accounts WHERE id = ?', (from_account,))
        src = cur.fetchone()
        cur.execute('SELECT id, balance FROM accounts WHERE id = ?', (to_account,))
        dst = cur.fetchone()
        if not src or not dst:
            conn.rollback()
            raise ValueError('source or destination account not found')
        if src['balance'] < amount_cents:
            conn.rollback()
            raise ValueError('insufficient funds')
        new_src = src['balance'] - amount_cents
        new_dst = dst['balance'] + amount_cents
        cur.execute('UPDATE accounts SET balance = ? WHERE id = ?', (new_src, from_account))
        cur.execute('UPDATE accounts SET balance = ? WHERE id = ?', (new_dst, to_account))
        ts = int(time.time())
        cur.execute('INSERT INTO transactions (account_id, type, amount, ts, note, related_account) VALUES (?, ?, ?, ?, ?, ?)',
                    (from_account, 'transfer_out', int(amount_cents), ts, None, to_account))
        cur.execute('INSERT INTO transactions (account_id, type, amount, ts, note, related_account) VALUES (?, ?, ?, ?, ?, ?)',
                    (to_account, 'transfer_in', int(amount_cents), ts, None, from_account))
        conn.commit()
    finally:
        conn.close()

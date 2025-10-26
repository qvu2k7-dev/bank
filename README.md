Mini Banking API (Flask + SQLite)

This repository contains a minimal bank-like API to store accounts and perform simple transactions (deposit, withdraw, transfer).

Quick start (Windows PowerShell):

1. Create and activate venv (optional but recommended):

```powershell
python -m venv .venv; .\.venv\Scripts\Activate.ps1
```

2. Install dependencies:

```powershell
pip install -r requirements.txt
```

3. Run the app:

```powershell
python app.py
```

Endpoints:

- POST /accounts {"name": "Alice", "initial_balance": 10.50}
- GET /accounts/<id>
- POST /accounts/<id>/deposit {"amount": 5.0}
- POST /accounts/<id>/withdraw {"amount": 3.0}
- POST /transfer {"from_account": 1, "to_account": 2, "amount": 2.5}
- GET /accounts/<id>/transactions

Notes:

- Amounts are decimal numbers in JSON and internally stored as integer cents to avoid float rounding problems.
- For testing, set environment variable BANK_DB to point to a different DB file (or an in-memory URI) before running.

Next steps (suggested):

- Add authentication/authorization
- Add pagination for transactions
- Add audits and stronger concurrency controls for production (use PostgreSQL)
- Add containerization and CI tests

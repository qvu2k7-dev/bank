import os
import tempfile
import json
import pytest

# Ensure we set BANK_DB before importing app/db

def setup_module(module):
    # create a temp file for sqlite
    fd, path = tempfile.mkstemp(prefix='bank_test_', suffix='.db')
    os.close(fd)
    os.environ['BANK_DB'] = path


def teardown_module(module):
    path = os.environ.get('BANK_DB')
    try:
        if path and os.path.exists(path):
            os.remove(path)
    except Exception:
        pass


def test_create_deposit_withdraw_transfer():
    import db
    from app import create_app

    db.init_db()
    app = create_app()
    client = app.test_client()

    # create accounts
    r = client.post('/accounts', json={'name': 'Alice', 'initial_balance': 100.0})
    assert r.status_code == 201
    alice = r.get_json()
    r2 = client.post('/accounts', json={'name': 'Bob', 'initial_balance': 10.0})
    assert r2.status_code == 201
    bob = r2.get_json()

    # deposit
    r = client.post(f"/accounts/{alice['id']}/deposit", json={'amount': 25.5})
    assert r.status_code == 200
    data = r.get_json()
    assert abs(data['balance'] - 125.5) < 1e-6

    # withdraw
    r = client.post(f"/accounts/{bob['id']}/withdraw", json={'amount': 5.0})
    assert r.status_code == 200
    data = r.get_json()
    assert abs(data['balance'] - 5.0) < 1e-6

    # transfer (Alice -> Bob)
    r = client.post('/transfer', json={'from_account': alice['id'], 'to_account': bob['id'], 'amount': 20.25})
    assert r.status_code == 200
    data = r.get_json()
    assert abs(data['from']['balance'] - (125.5 - 20.25)) < 1e-6
    assert abs(data['to']['balance'] - (5.0 + 20.25)) < 1e-6


def test_insufficient_funds():
    import db
    from app import create_app

    db.init_db()
    app = create_app()
    client = app.test_client()

    r = client.post('/accounts', json={'name': 'Carl', 'initial_balance': 1.0})
    assert r.status_code == 201
    carl = r.get_json()

    r = client.post(f"/accounts/{carl['id']}/withdraw", json={'amount': 5.0})
    assert r.status_code == 400
    data = r.get_json()
    assert 'insufficient' in data.get('error', '')

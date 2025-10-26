import os
from flask import Flask, request, jsonify, send_file
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity
from decimal import Decimal
from passlib.hash import pbkdf2_sha256
import db


def money_to_cents(value):
    # Accept numeric or string. Use Decimal for safe rounding.
    d = Decimal(str(value))
    return int((d * 100).to_integral_value())


def cents_to_money(cents):
    return float(Decimal(cents) / 100)


def create_app():
    app = Flask(__name__, static_folder='static', static_url_path='/static')
    app.config['JWT_SECRET_KEY'] = 'change-this-in-production'  # DEMO ONLY
    jwt = JWTManager(app)

    # Ensure DB is initialized
    db.init_db()

    @app.route('/')
    def index():
        return send_file('templates/index.html')

    @app.route('/auth/register', methods=['POST'])
    def register():
        payload = request.get_json() or {}
        username = payload.get('username')
        password = payload.get('password')
        if not username or not password:
            return jsonify({'error': 'username and password are required'}), 400
        
        try:
            password_hash = pbkdf2_sha256.hash(password)
            user_id = db.create_user(username, password_hash)
            token = create_access_token(identity=user_id)
            return jsonify({'token': token}), 201
        except ValueError as e:
            return jsonify({'error': str(e)}), 400

    @app.route('/auth/login', methods=['POST'])
    def login():
        payload = request.get_json() or {}
        username = payload.get('username')
        password = payload.get('password')
        if not username or not password:
            return jsonify({'error': 'username and password are required'}), 400

        user = db.get_user_by_username(username)
        if not user or not pbkdf2_sha256.verify(password, user['password_hash']):
            return jsonify({'error': 'invalid credentials'}), 401

        token = create_access_token(identity=user['id'])
        return jsonify({'token': token})

    @app.route('/accounts', methods=['GET'])
    @jwt_required()
    def list_accounts():
        user_id = get_jwt_identity()
        accounts = db.get_user_accounts(user_id)
        for acc in accounts:
            acc['balance'] = cents_to_money(acc['balance'])
        return jsonify(accounts)

    @app.route('/accounts', methods=['POST'])
    @jwt_required()
    def create_account():
        user_id = get_jwt_identity()
        payload = request.get_json() or {}
        name = payload.get('name')
        initial = payload.get('initial_balance', 0)
        if not name:
            return jsonify({'error': 'name is required'}), 400
        try:
            cents = money_to_cents(initial)
        except Exception:
            return jsonify({'error': 'invalid initial_balance'}), 400
        acc_id = db.create_account(name, user_id, cents)
        account = db.get_account(acc_id)
        account['balance'] = cents_to_money(account['balance'])
        return jsonify(account), 201

    @app.route('/accounts/<int:account_id>', methods=['GET'])
    @jwt_required()
    def get_account(account_id):
        user_id = get_jwt_identity()
        account = db.get_account(account_id)
        if not account:
            return jsonify({'error': 'not found'}), 404
        if account['user_id'] != user_id:
            return jsonify({'error': 'unauthorized'}), 403
        account['balance'] = cents_to_money(account['balance'])
        return jsonify(account)

    @app.route('/accounts/<int:account_id>/deposit', methods=['POST'])
    @jwt_required()
    def deposit(account_id):
        user_id = get_jwt_identity()
        if not db.check_account_ownership(account_id, user_id):
            return jsonify({'error': 'unauthorized'}), 403
        
        payload = request.get_json() or {}
        amount = payload.get('amount')
        if amount is None:
            return jsonify({'error': 'amount is required'}), 400
        try:
            cents = money_to_cents(amount)
            if cents <= 0:
                raise ValueError()
        except Exception:
            return jsonify({'error': 'invalid amount'}), 400
        try:
            tx_id = db.deposit(account_id, cents, note=payload.get('note'))
        except ValueError as e:
            return jsonify({'error': str(e)}), 400
        account = db.get_account(account_id)
        account['balance'] = cents_to_money(account['balance'])
        return jsonify(account)

    @app.route('/accounts/<int:account_id>/withdraw', methods=['POST'])
    @jwt_required()
    def withdraw(account_id):
        user_id = get_jwt_identity()
        if not db.check_account_ownership(account_id, user_id):
            return jsonify({'error': 'unauthorized'}), 403

        payload = request.get_json() or {}
        amount = payload.get('amount')
        if amount is None:
            return jsonify({'error': 'amount is required'}), 400
        try:
            cents = money_to_cents(amount)
            if cents <= 0:
                raise ValueError()
        except Exception:
            return jsonify({'error': 'invalid amount'}), 400
        try:
            tx_id = db.withdraw(account_id, cents, note=payload.get('note'))
        except ValueError as e:
            return jsonify({'error': str(e)}), 400
        account = db.get_account(account_id)
        account['balance'] = cents_to_money(account['balance'])
        return jsonify(account)

    @app.route('/transfer', methods=['POST'])
    @jwt_required()
    def transfer():
        user_id = get_jwt_identity()
        payload = request.get_json() or {}
        src = payload.get('from_account')
        dst = payload.get('to_account')
        amt = payload.get('amount')
        if not src or not dst or amt is None:
            return jsonify({'error': 'from_account, to_account and amount are required'}), 400
        try:
            cents = money_to_cents(amt)
            if cents <= 0:
                raise ValueError()
        except Exception:
            return jsonify({'error': 'invalid amount'}), 400
        
        # Verify ownership of source account
        if not db.check_account_ownership(int(src), user_id):
            return jsonify({'error': 'unauthorized'}), 403

        try:
            db.transfer(int(src), int(dst), cents)
        except ValueError as e:
            return jsonify({'error': str(e)}), 400
        src_acc = db.get_account(int(src))
        dst_acc = db.get_account(int(dst))
        src_acc['balance'] = cents_to_money(src_acc['balance'])
        dst_acc['balance'] = cents_to_money(dst_acc['balance'])
        return jsonify({'from': src_acc, 'to': dst_acc})

    @app.route('/accounts/<int:account_id>/transactions', methods=['GET'])
    @jwt_required()
    def transactions(account_id):
        user_id = get_jwt_identity()
        if not db.check_account_ownership(account_id, user_id):
            return jsonify({'error': 'unauthorized'}), 403

        page = request.args.get('page', 1, type=int)
        per_page = min(request.args.get('per_page', 10, type=int), 100)
        offset = (page - 1) * per_page
        
        txs = db.list_transactions(account_id, limit=per_page, offset=offset)
        total = db.count_transactions(account_id)
        
        # convert amounts
        for t in txs:
            t['amount'] = cents_to_money(t['amount'])
        
        return jsonify({
            'transactions': txs,
            'pagination': {
                'page': page,
                'per_page': per_page,
                'total': total,
                'pages': (total + per_page - 1) // per_page
            }
        })

    return app


if __name__ == '__main__':
    app = create_app()
    app.run(host='0.0.0.0', port=5000, debug=True)

"""
utility di sicurezza: hashing e verifica password, decoratori JWT.
"""

import bcrypt
from functools import wraps

from flask import jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt

def hash_password(plain: str) -> str:
    """Restituisce l'hash bcrypt della password in chiaro.
    Da usare al momento della creazione / aggiornamento di un utente."""
    salt   = bcrypt.gensalt()
    hashed = bcrypt.hashpw(plain.encode("utf-8"), salt)
    return hashed.decode("utf-8")

# Confronta la password in chiaro con l'hash salvato nel DB.
def verify_password(user, plain: str) -> bool:
    if not user or not user.password_hash:
        return False
    return bcrypt.checkpw(plain.encode("utf-8"), user.password_hash.encode("utf-8"))

def roles_required(*allowed_roles: str):
    """Decoratore che verifica che il JWT sia valido E che il claim 'role'
    sia tra quelli consentiti."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            claims = get_jwt()
            role   = claims.get("role", "")
            if role not in allowed_roles:
                return jsonify(
                    error=True,
                    errormessage="Accesso non autorizzato per il ruolo corrente"
                ), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator

# verifica solo che il JWT sia presente e valido, senza controllare il ruolo.
def jwt_required_custom(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            verify_jwt_in_request()
        except Exception:
            return jsonify(error=True, errormessage="Token JWT mancante o non valido"), 401
        return fn(*args, **kwargs)
    return wrapper
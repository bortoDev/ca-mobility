"""
Decoratori di autorizzazione basati sul ruolo.
(uso equivalente dei middleware che abbiamo usato sul back-end di taw con express)
"""

from functools import wraps
from flask import jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt


# consente l'accesso solo agli utenti con un ruolo equivalente a quello passato come argomento (claim "role" del JWT)
# 401 se il token manca o non e' valido (gestito da verify_jwt_in_request + handler del JWTManager)
# 403 se il ruolo non e' tra quelli ammessi
def role_required(*allowed_roles: str):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            # richiedo il jwt
            verify_jwt_in_request()

            # estraggo i ruolo e controllo sia tra quelli ammessi
            claims = get_jwt()
            role = claims.get("role")

            if role not in allowed_roles:
                # Stessa forma di tutti gli altri errori del contratto OpenAPI:
                return jsonify(
                    error=True,
                    errormessage="Accesso negato: ruolo non autorizzato.",
                ), 403

            return fn(*args, **kwargs)

        return wrapper

    return decorator
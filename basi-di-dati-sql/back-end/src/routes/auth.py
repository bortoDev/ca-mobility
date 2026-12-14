"""
Blueprint di autenticazione.

GET  /api/        -> informazioni sull'API e lista endpoint
POST /api/login   -> login via HTTP Basic Auth, restituisce un JWT (Bearer)

"""

from flask import Blueprint, request, jsonify
from flask_jwt_extended import create_access_token

from models import User
from utils.security import verify_password
from utils.helpers import ROLE_DB2API

auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/", methods=["GET"])
def home():
    return jsonify({
        "api_version": "1.0",
        "auth": "JWT Bearer token (via POST /api/login con HTTP Basic auth)",
        "endpoints": [
            "POST   /api/login",
            "GET    /api/users/me",
            "GET    /api/users?role=",
            "GET    /api/institutions?country=",
            "POST   /api/institutions",
            "DELETE /api/institutions/<id>",
            "GET    /api/applications",
            "POST   /api/applications",
            "GET    /api/applications/<id>",
            "GET    /api/applications/<id>/documents",
            "PATCH  /api/applications/<id>/dates",
            "PATCH  /api/applications/<id>/pre-departure",
            "PATCH  /api/applications/<id>/close",
            "PATCH  /api/applications/<id>/cancel",
            "GET    /api/applications/<id>/learning_agreement",
            "POST   /api/applications/<id>/learning_agreement",
            "PATCH  /api/applications/<id>/learning_agreement/review",
            "GET    /api/applications/<id>/learning_agreement/modifications",
            "POST   /api/applications/<id>/learning_agreement/modifications",
            "PATCH  /api/applications/<id>/learning_agreement/modifications/<mod_id>/review",
            "GET    /api/applications/<id>/transcript",
            "POST   /api/applications/<id>/transcript",
            "GET    /api/applications/<id>/exams",
            "POST   /api/applications/<id>/exams",
            "PATCH  /api/applications/<id>/exams/<exam_id>",
            "DELETE /api/applications/<id>/exams/<exam_id>",
            "PATCH  /api/applications/<id>/exams/<exam_id>/grade",
            "PATCH  /api/applications/<id>/exams/<exam_id>/approve",
        ],
    }), 200


@auth_bp.route("/login", methods=["POST"])
def login():
    # Le credenziali arrivano via HTTP Basic Auth (header Authorization: Basic ...)
    auth = request.authorization
    if not auth or not auth.username or not auth.password:
        return jsonify(error=True, errormessage="Credenziali Basic mancanti"), 401

    user = User.query.filter_by(email=auth.username).first()
    if not user:
        return jsonify(error=True, errormessage="Email non valida"), 401

    if not verify_password(user, auth.password):
        return jsonify(error=True, errormessage="Password non valida"), 401

    # L'identita' del JWT e' l'id utente; ruolo (in inglese, come nel backend TS)
    # ed email viaggiano come claim aggiuntivi.
    token = create_access_token(
        identity=str(user.id),
        additional_claims={"role": ROLE_DB2API.get(user.ruolo, user.ruolo), "mail": user.email},
    )
    return jsonify(error=False, errormessage="", token=token), 200
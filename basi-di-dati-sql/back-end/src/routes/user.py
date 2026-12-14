"""
Blueprint utenti.

GET /api/users/me        -> dati dell'utente autenticato
GET /api/users?role=XXX  -> lista utenti, opzionalmente filtrata per ruolo


"""

from flask import Blueprint, request, jsonify

from models import db, User
from utils.decorators import role_required
from utils.helpers import current_user_id, err, ok, ROLE_API2DB
from utils import serializers

user_bp = Blueprint("user", __name__)


@user_bp.route("/me", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def me():
    """Dati dell'utente loggato, ricavato dall'id contenuto nel JWT."""
    user = db.session.get(User, current_user_id())
    if not user:
        return err(404, "Utente non trovato")
    return ok({"user": serializers.user_public(user)})


@user_bp.route("/", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def list_users():
    # Elenco utenti con filtro opzionale per ruolo. Il frontend lo usa soprattutto
    # per popolare la tendina dei docenti referenti quando si crea una pratica.
    role = request.args.get("role")  # valore inglese del contratto TS (es. 'student')
    role_db = None
    if role:
        role_db = ROLE_API2DB.get(role)
        if role_db is None:
            return err(400, "Filtro ruolo non valido")

    query = User.query
    if role_db:
        query = query.filter_by(ruolo=role_db)

    users = query.all()
    return ok({"users": [serializers.user_public(u) for u in users]})
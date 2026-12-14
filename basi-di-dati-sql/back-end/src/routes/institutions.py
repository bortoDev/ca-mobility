"""
Blueprint istituti partner.

GET    /api/institutions              -> lista (tutti gli utenti autenticati)
GET    /api/institutions?country=XXX  -> lista filtrata per paese
POST   /api/institutions              -> crea (solo ufficio_overseas)
DELETE /api/institutions/<id>         -> elimina (solo ufficio_overseas)
"""

from flask import Blueprint, request, jsonify

from models import db, Institution
from utils.decorators import role_required
from utils.helpers import err, ok
from utils import serializers

institution_bp = Blueprint("institutions", __name__)


@institution_bp.route("/", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def get_institutions():
    """Lista degli istituti partner, con filtro opzionale per paese (?country=)."""
    country = request.args.get("country")
    query = Institution.query
    if country:
        query = query.filter_by(paese=country)
    items = query.all()
    # il TS risponde con un array nudo
    return jsonify([serializers.institution(i) for i in items]), 200


@institution_bp.route("/", methods=["POST"])
@role_required("overseas_staff")
def create_institution():
    """Aggiunge un istituto partner alla lista. Riservato all'ufficio Overseas."""
    data = request.get_json(silent=True) or {}
    # Accetta sia chiavi italiane sia gli alias inglesi del backend TS
    nome = data.get("nome") or data.get("name")
    paese = data.get("paese") or data.get("country")
    citta = data.get("citta") or data.get("city")
    sito_web = data.get("sito_web") or data.get("website")  # opzionale

    if not nome or not paese or not citta:
        return err(400, "Campi obbligatori: nome, paese, citta")

    inst = Institution(nome=nome, paese=paese, citta=citta, sito_web=sito_web)
    db.session.add(inst)
    db.session.commit()
    # il TS risponde con l'istituto creato (nudo)
    return jsonify(serializers.institution(inst)), 201


@institution_bp.route("/<int:id>", methods=["DELETE"])
@role_required("overseas_staff")
def delete_institution(id):
    """Rimuove un istituto partner. Se e' ancora riferito da qualche pratica la
    FK lo impedisce e rispondiamo 409. Riservato all'ufficio Overseas."""
    inst = db.session.get(Institution, id)
    if not inst:
        return err(404, "Istituto non trovato")
    snapshot = serializers.institution(inst)  # serializza prima della delete
    try:
        db.session.delete(inst)
        db.session.commit()
    except Exception:
        # l'istituto e' referenziato da una o piu' pratiche -> vincolo di FK
        db.session.rollback()
        return err(409, "Impossibile eliminare: l'istituto e' usato da almeno una pratica")
    # il TS risponde con l'istituto eliminato (nudo)
    return jsonify(snapshot), 200
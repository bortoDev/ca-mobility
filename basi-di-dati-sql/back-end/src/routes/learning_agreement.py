"""
Blueprint Learning Agreement

GET   /api/applications/<id>/learning_agreement          -> scarica l'ultima versione (PDF)
POST  /api/applications/<id>/learning_agreement          -> upload nuova versione (studente owner)
PATCH /api/applications/<id>/learning_agreement/review   -> approva/rifiuta il LA (docente referente)

Modifiche durante la mobilita':
GET   /api/applications/<id>/learning_agreement/modifications
POST  /api/applications/<id>/learning_agreement/modifications                 -> proponi modifica (studente)
PATCH /api/applications/<id>/learning_agreement/modifications/<mod_id>/review  -> approva/rifiuta (docente)

MODELLO
-------
Il Learning Agreement è UN'UNICA entità che unisce il piano (mapping esami) e il
documento PDF firmato. Una versione può esistere in stato 'bozza' (mapping già
inseriti, PDF non ancora caricato => file_path NULL): l'upload del PDF la promuove
a 'in_attesa'. Per questo l'upload, se trova una versione editabile (bozza o
in_attesa), vi allega il file invece di crearne una nuova, così documento e
mapping restano nella stessa versione.
"""

import os
import json
import datetime
from flask import Blueprint, request, send_file

from models import db, Application, LearningAgreement, Exam
from utils.decorators import role_required
from utils.helpers import (
    current_role, current_user_id, can_view_application,
    latest_la, editable_la, next_la_version, err, ok,
)
from utils import serializers
from utils.files import save_upload, delete_file

la_bp = Blueprint("learning_agreement", __name__)

_EXAM_FIELDS = ("codice_estero", "titolo_estero", "crediti_estero",
                "codice_cafoscari", "titolo_cafoscari", "crediti_cafoscari")


def _normalize_exam(m: dict) -> dict | None:
    """Mappa un esame accettando chiavi italiane o gli alias inglesi del backend TS."""
    out = {
        "codice_estero":     m.get("codice_estero")     or m.get("foreingCourseCode"),
        "titolo_estero":     m.get("titolo_estero")     or m.get("foreingCourseTitle"),
        "crediti_estero":    m.get("crediti_estero")    or m.get("foreingCourseCredits"),
        "codice_cafoscari":  m.get("codice_cafoscari")  or m.get("homeCourseCode"),
        "titolo_cafoscari":  m.get("titolo_cafoscari")  or m.get("homeCourseTitle"),
        "crediti_cafoscari": m.get("crediti_cafoscari") or m.get("homeCourseCredits"),
    }
    if not all(out[f] is not None and out[f] != "" for f in _EXAM_FIELDS):
        return None
    return out


# ── GET: scarica l'ultima versione del LA ────────────────────────────────────
@la_bp.route("/", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def get_learning_agreement(id):
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if not can_view_application(app, current_role(), current_user_id()):
        return err(403, "Non autorizzato")

    la = latest_la(app)
    # una bozza non ha PDF allegato: per il download equivale a "nessun LA caricato"
    if not la or not la.file_path:
        return err(404, "Nessun Learning Agreement caricato")

    if not os.path.exists(la.file_path):
        return err(404, "File non trovato su disco")

    return send_file(os.path.abspath(la.file_path),
                     mimetype="application/pdf",
                     as_attachment=False,
                     download_name=la.file_name or "learning_agreement.pdf")


# ── POST: upload nuova versione del LA ───────────────────────────────────────
@la_bp.route("/", methods=["POST"])
@role_required("student")
def upload_learning_agreement(id):
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if app.id_utente != current_user_id():
        return err(403, "Solo lo studente proprietario puo' caricare il LA")

    # upload consentito in 'creata' (primo upload) o 'in_attesa_approvazione_la' (LA rifiutato -> ricarica)
    if app.stato not in ("creata", "in_attesa_approvazione_la"):
        return err(400, f"Impossibile caricare il LA nello stato '{app.stato}'")

    file = request.files.get("file")
    try:
        saved_path = save_upload(file, app.id, "learning_agreements")
    except ValueError as e:
        return err(400, str(e))

    # Se esiste una versione editabile (bozza con i mapping già inseriti, oppure
    # una versione 'in_attesa' di cui ricaricare il PDF), vi alleghiamo il file
    # invece di creare una nuova versione: piano + documento restano insieme.
    la = editable_la(app)
    if la is not None:
        old_path = la.file_path
        la.file_path = saved_path
        la.file_name = file.filename
        la.data_caricamento = datetime.date.today()
        la.stato = "in_attesa"
        la.data_decisione = None
        la.motivazione_rifiuto = None
        if old_path:
            delete_file(old_path)
    else:
        # ultima versione approvata/rifiutata (o nessuna): nasce una nuova versione
        la = LearningAgreement(
            id_pratica=app.id,
            versione=next_la_version(app),
            file_path=saved_path,
            file_name=file.filename,
            data_caricamento=datetime.date.today(),
            stato="in_attesa",
        )
        db.session.add(la)

    app.stato = "in_attesa_approvazione_la"
    db.session.commit()
    return ok({"application": serializers.application(app, full=True)})


# ── PATCH /review: il docente approva o rifiuta il LA ────────────────────────
@la_bp.route("/review", methods=["PATCH"])
@role_required("academic_coordinator")
def review_learning_agreement(id):
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if app.id_docente != current_user_id():
        return err(403, "Solo il docente referente puo' valutare il LA")
    if app.stato != "in_attesa_approvazione_la":
        return err(400, "La pratica non e' in attesa di approvazione del LA")

    data = request.get_json(silent=True) or {}
    decision = data.get("decision")
    motivation = data.get("motivation")

    if decision not in ("approved", "rejected"):
        return err(400, "decision deve essere 'approved' o 'rejected'")
    if decision == "rejected" and not motivation:
        return err(400, "La motivazione e' obbligatoria in caso di rifiuto")

    # valuta l'ultima versione ancora in attesa
    la = latest_la(app)
    if not la or la.stato != "in_attesa":
        return err(400, "Nessun Learning Agreement in attesa di valutazione")

    if decision == "approved":
        la.stato = "approvato"
        la.data_decisione = datetime.date.today()
        la.motivazione_rifiuto = None
    else:
        la.stato = "rifiutato"
        la.data_decisione = datetime.date.today()
        la.motivazione_rifiuto = motivation
        # la pratica resta 'in_attesa_approvazione_la': lo studente caricara' una nuova versione

    db.session.commit()
    return ok({"application": serializers.application(app, full=True)})


# ── GET /modifications: storico delle versioni del LA ────────────────────────
@la_bp.route("/modifications", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def get_learning_agreement_modifications(id):
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if not can_view_application(app, current_role(), current_user_id()):
        return err(403, "Non autorizzato")

    # come nel TS, laModifications contiene solo le PROPOSTE di modifica
    # (le versioni del LA con una descrizione), non il LA iniziale.
    mods = [
        la for la in app.learning_agreements.order_by(LearningAgreement.versione).all()
        if la.descrizione_modifica
    ]
    return ok({"laModifications": [serializers.la_modification_entry(la) for la in mods]})


# ── POST /modifications: lo studente propone una modifica (con nuovo LA) ──────
@la_bp.route("/modifications", methods=["POST"])
@role_required("student")
def create_learning_agreement_modification(id):
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if app.id_utente != current_user_id():
        return err(403, "Solo lo studente proprietario puo' proporre una modifica")

    # le modifiche sono ammesse solo durante la mobilita'
    if app.stato != "mobilita_in_corso":
        return err(400, f"Impossibile proporre una modifica nello stato '{app.stato}' (atteso 'mobilita_in_corso')")

    # una sola proposta in sospeso alla volta (nessun LA 'in_attesa')
    pending = app.learning_agreements.filter_by(stato="in_attesa").first()
    if pending:
        return err(400, "C'e' gia' una modifica in attesa di valutazione")

    description = (request.form.get("description") or "").strip()
    if not description:
        return err(400, "E' richiesta una descrizione testuale della modifica")

    # examMappings arriva come stringa JSON dentro il multipart/form-data
    raw = request.form.get("examMappings")
    try:
        mappings = json.loads(raw) if isinstance(raw, str) else raw
    except (TypeError, json.JSONDecodeError):
        return err(400, "examMappings deve essere un array JSON valido")
    if not isinstance(mappings, list) or len(mappings) == 0:
        return err(400, "examMappings deve essere un array non vuoto")

    normalized = []
    for m in mappings:
        nm = _normalize_exam(m) if isinstance(m, dict) else None
        if nm is None:
            return err(400, "Ogni esame deve contenere tutti i campi richiesti")
        try:
            nm["crediti_estero"] = int(nm["crediti_estero"])
            nm["crediti_cafoscari"] = int(nm["crediti_cafoscari"])
        except (TypeError, ValueError):
            return err(400, "I crediti devono essere numeri interi")
        if nm["crediti_estero"] <= 0 or nm["crediti_cafoscari"] <= 0:
            return err(400, "I crediti devono essere maggiori di zero")
        normalized.append(nm)

    file = request.files.get("file")
    try:
        saved_path = save_upload(file, app.id, "learning_agreements")
    except ValueError as e:
        return err(400, str(e))

    # nuova versione del LA con la proposta di modifica
    la = LearningAgreement(
        id_pratica=app.id,
        versione=next_la_version(app),
        file_path=saved_path,
        file_name=file.filename,
        data_caricamento=datetime.date.today(),
        descrizione_modifica=description,
        proposto_da=current_user_id(),
        stato="in_attesa",
    )
    db.session.add(la)
    db.session.flush()   # serve l'id del LA per agganciare gli esami

    for nm in normalized:
        db.session.add(Exam(
            id_la=la.id,
            codice_estero=nm["codice_estero"],
            titolo_estero=nm["titolo_estero"],
            crediti_estero=nm["crediti_estero"],
            codice_cafoscari=nm["codice_cafoscari"],
            titolo_cafoscari=nm["titolo_cafoscari"],
            crediti_cafoscari=nm["crediti_cafoscari"],
            esito_riconoscimento="in_attesa",
        ))

    db.session.commit()
    return ok({"application": serializers.application(app, full=True)})


# ── PATCH /modifications/<mod_id>/review: il docente valuta la proposta ───────
@la_bp.route("/modifications/<int:mod_id>/review", methods=["PATCH"])
@role_required("academic_coordinator")
def review_learning_agreement_modification(id, mod_id):
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if app.id_docente != current_user_id():
        return err(403, "Solo il docente referente puo' valutare la modifica")

    data = request.get_json(silent=True) or {}
    decision = data.get("decision")
    motivation = data.get("motivation")

    if decision not in ("approved", "rejected"):
        return err(400, "decision deve essere 'approved' o 'rejected'")
    if decision == "rejected" and not motivation:
        return err(400, "La motivazione e' obbligatoria in caso di rifiuto")

    la = LearningAgreement.query.filter_by(id=mod_id, id_pratica=app.id).first()
    if not la:
        return err(404, "Modifica non trovata")
    if la.stato != "in_attesa":
        return err(400, "La modifica e' gia' stata valutata")

    la.revisionato_da = current_user_id()
    if decision == "approved":
        la.stato = "approvato"
        la.data_decisione = datetime.date.today()
        la.motivazione_rifiuto = None
        # la nuova versione + i nuovi esami diventano quelli in vigore
    else:
        la.stato = "rifiutato"
        la.data_decisione = datetime.date.today()
        la.motivazione_rifiuto = motivation
        # la versione approvata precedente torna automaticamente in vigore (resta in archivio)

    db.session.commit()
    return ok({"application": serializers.application(app, full=True)})
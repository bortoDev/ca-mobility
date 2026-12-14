"""
Blueprint mapping esami

GET    /api/applications/<id>/exams                 -> lista esami del LA corrente
POST   /api/applications/<id>/exams                 -> aggiunge un esame (studente)
PATCH  /api/applications/<id>/exams/<exam_id>       -> modifica un esame (studente)
DELETE /api/applications/<id>/exams/<exam_id>       -> elimina un esame (studente)
PATCH  /api/applications/<id>/exams/<exam_id>/grade -> voto + data (studente)
PATCH  /api/applications/<id>/exams/<exam_id>/approve -> riconoscimento (docente referente)

"""

import datetime
from flask import Blueprint, request

from models import db, Application, Exam, LearningAgreement
from utils.decorators import role_required
from utils.helpers import (
    current_role, current_user_id, can_view_application,
    latest_la, effective_la, editable_la, next_la_version,
    can_edit_exam_mappings, status_db2api, err, ok,
)
from utils import serializers

exam_bp = Blueprint("exams", __name__)

_EXAM_FIELDS = {
    "codice_estero": "foreingCourseCode",
    "titolo_estero": "foreingCourseTitle",
    "crediti_estero": "foreingCourseCredits",
    "codice_cafoscari": "homeCourseCode",
    "titolo_cafoscari": "homeCourseTitle",
    "crediti_cafoscari": "homeCourseCredits",
}


def _get_app_owned_by_student(id):
    """Ritorna (app, error_response). app appartiene allo studente loggato."""
    app = db.session.get(Application, id)
    if not app:
        return None, err(404, "Pratica non trovata")
    if app.id_utente != current_user_id():
        return None, err(403, "Non autorizzato")
    return app, None


def _ensure_draft_la(app):
    """
    LA su cui aggiungere i mapping. Se non esiste una versione editabile
    (bozza o in_attesa) ne crea una nuova in stato 'bozza' senza PDF: è il caso
    della prima stesura del piano (pratica 'creata') o di una nuova stesura dopo
    un rifiuto. Va invocata solo dopo aver verificato can_edit_exam_mappings().
    """
    la = editable_la(app)
    if la:
        return la
    la = LearningAgreement(
        id_pratica=app.id,
        versione=next_la_version(app),
        file_path=None,
        file_name=None,
        stato="bozza",
    )
    db.session.add(la)
    db.session.flush()
    return la


def _find_exam(app, exam_id):
    """Trova un esame appartenente a una qualsiasi versione del LA della pratica."""
    exam = db.session.get(Exam, exam_id)
    if exam and exam.learning_agreement and exam.learning_agreement.id_pratica == app.id:
        return exam
    return None


# ── GET: lista esami del LA corrente ─────────────────────────────────────────
@exam_bp.route("/", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def get_exams(id):
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if not can_view_application(app, current_role(), current_user_id()):
        return err(403, "Non autorizzato")

    la = effective_la(app) or latest_la(app)
    esami = la.esami.all() if la else []
    return ok({"examMappings": [serializers.exam(e) for e in esami]})


# ── POST: aggiunge un esame al LA corrente (solo prima dell'approvazione) ─────
@exam_bp.route("/", methods=["POST"])
@role_required("student")
def add_exam(id):
    app, e = _get_app_owned_by_student(id)
    if e:
        return e

    # Per contratto: ammesso negli stati API 'created' o 'waiting_for_la_approval'.
    if not can_edit_exam_mappings(app):
        return err(400, "Gli esami si possono aggiungere solo prima dell'approvazione del Learning Agreement")

    data = request.get_json(silent=True) or {}
    values = {}
    for it_key, en_key in _EXAM_FIELDS.items():
        v = data.get(it_key, data.get(en_key))
        if v is None or v == "":
            return err(400, "Tutti i campi del mapping esame sono obbligatori")
        values[it_key] = v

    try:
        crediti_estero = int(values["crediti_estero"])
        crediti_cafoscari = int(values["crediti_cafoscari"])
    except (TypeError, ValueError):
        return err(400, "I crediti devono essere numeri interi")
    if crediti_estero <= 0 or crediti_cafoscari <= 0:
        return err(400, "I crediti devono essere maggiori di zero")

    # la bozza viene creata solo dopo la validazione dei campi
    la = _ensure_draft_la(app)

    exam = Exam(
        id_la=la.id,
        codice_estero=values["codice_estero"],
        titolo_estero=values["titolo_estero"],
        crediti_estero=crediti_estero,
        codice_cafoscari=values["codice_cafoscari"],
        titolo_cafoscari=values["titolo_cafoscari"],
        crediti_cafoscari=crediti_cafoscari,
        esito_riconoscimento="in_attesa",
    )
    db.session.add(exam)
    db.session.commit()
    return ok({"examMappings": [serializers.exam(x) for x in la.esami.all()]})


# ── PATCH: modifica un esame (solo prima dell'approvazione) ──────────────────
@exam_bp.route("/<int:exam_id>", methods=["PATCH"])
@role_required("student")
def update_exam(id, exam_id):
    app, e = _get_app_owned_by_student(id)
    if e:
        return e

    if not can_edit_exam_mappings(app):
        return err(400, "Gli esami si possono modificare solo prima dell'approvazione del Learning Agreement")

    la = editable_la(app)
    if not la:
        return err(404, "Esame non trovato nel LA corrente")

    exam = _find_exam(app, exam_id)
    if not exam or exam.id_la != la.id:
        return err(404, "Esame non trovato nel LA corrente")

    data = request.get_json(silent=True) or {}
    for it_key, en_key in _EXAM_FIELDS.items():
        v = data.get(it_key, data.get(en_key))
        if v is not None and v != "":
            if it_key.startswith("crediti_"):
                try:
                    v = int(v)
                except (TypeError, ValueError):
                    return err(400, "I crediti devono essere numeri interi")
                if v <= 0:
                    return err(400, "I crediti devono essere maggiori di zero")
            setattr(exam, it_key, v)

    # Come nel backend TS: il mapping e' cambiato, quindi un'eventuale approvazione
    # del docente (fase pre-partenza) non e' piu' valida e va richiesta di nuovo.
    exam.esito_riconoscimento = "in_attesa"
    exam.nota_riconoscimento = None
    exam.data_decisione_riconoscimento = None
    exam.valutato_da = None

    db.session.commit()
    return ok({"examMappings": [serializers.exam(x) for x in la.esami.all()]})


# ── DELETE: elimina un esame (solo prima dell'approvazione) ──────────────────
@exam_bp.route("/<int:exam_id>", methods=["DELETE"])
@role_required("student")
def delete_exam(id, exam_id):
    app, e = _get_app_owned_by_student(id)
    if e:
        return e

    if not can_edit_exam_mappings(app):
        return err(400, "Gli esami si possono eliminare solo prima dell'approvazione del Learning Agreement")

    la = editable_la(app)
    if not la:
        return err(404, "Esame non trovato nel LA corrente")

    exam = _find_exam(app, exam_id)
    if not exam or exam.id_la != la.id:
        return err(404, "Esame non trovato nel LA corrente")

    db.session.delete(exam)
    db.session.commit()
    return ok({"examMappings": [serializers.exam(x) for x in la.esami.all()]})


# ── PATCH /grade: lo studente inserisce voto e data ──────────────────────────
@exam_bp.route("/<int:exam_id>/grade", methods=["PATCH"])
@role_required("student")
def update_exam_grade(id, exam_id):
    app, e = _get_app_owned_by_student(id)
    if e:
        return e

    api_status = status_db2api(app)
    if api_status not in ("mobility_in_progress", "under_exam_recognition"):
        return err(400, f"Impossibile aggiornare il voto nello stato '{api_status}'")

    exam = _find_exam(app, exam_id)
    if not exam:
        return err(404, "Esame non trovato")

    data = request.get_json(silent=True) or {}
    voto = data.get("voto_ottenuto", data.get("gradeObtained"))
    data_raw = data.get("data_superamento", data.get("examDate"))
    if voto is None or not data_raw:
        return err(400, "voto_ottenuto e data_superamento sono obbligatori")

    try:
        voto = int(voto)
    except (TypeError, ValueError):
        return err(400, "voto_ottenuto deve essere un intero (18-31, 31 = 30 e lode)")
    if not (18 <= voto <= 31):
        return err(400, "Il voto deve essere compreso tra 18 e 31")

    try:
        data_sup = datetime.date.fromisoformat(data_raw)
    except (TypeError, ValueError):
        return err(400, "data_superamento non valida (atteso YYYY-MM-DD)")

    exam.voto_ottenuto = voto
    exam.data_superamento = data_sup
    db.session.commit()
    return ok({"exam": serializers.exam(exam)})


# ── PATCH /approve: il docente approva o rifiuta il riconoscimento ───────────
@exam_bp.route("/<int:exam_id>/approve", methods=["PATCH"])
@role_required("academic_coordinator")
def approve_exam_recognition(id, exam_id):
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if app.id_docente != current_user_id():
        return err(403, "Solo il docente referente puo' valutare il riconoscimento")

    # Come nel backend TS il docente valuta gli esami in DUE momenti:
    #   1) PRIMA della partenza ('waiting_for_la_approval'): approva il MAPPING
    #      esame (OC -> EC), senza voto.
    #   2) DOPO il rientro ('under_exam_recognition'): RICONOSCIMENTO finale
    #      dell'esame insieme al voto preso all'estero (dal Transcript).
    api_status = status_db2api(app)
    if api_status not in ("waiting_for_la_approval", "under_exam_recognition"):
        return err(400, f"Impossibile valutare gli esami nello stato '{api_status}'")
    is_recognition = api_status == "under_exam_recognition"

    exam = _find_exam(app, exam_id)
    if not exam:
        return err(404, "Esame non trovato")

    data = request.get_json(silent=True) or {}
    decision = data.get("recognitionDecision", data.get("esito_riconoscimento"))
    note = data.get("recognitionNote", data.get("nota_riconoscimento"))

    # mappa eventuali valori inglesi su quelli del modello
    decision = {"approved": "approvato", "rejected": "rifiutato"}.get(decision, decision)
    if decision not in ("approvato", "rifiutato"):
        return err(400, "esito_riconoscimento deve essere 'approvato' o 'rifiutato'")
    if decision == "rifiutato" and not note:
        return err(400, "La nota e' obbligatoria in caso di rifiuto")

    # Solo nella fase di RICONOSCIMENTO finale (post-rientro) per approvare serve il
    # voto: il riconoscimento certifica il voto ottenuto all'estero. Un rifiuto non
    # richiede mai il voto, cosi' come l'approvazione del mapping pre-partenza.
    if is_recognition and decision == "approvato" and (exam.voto_ottenuto is None or exam.data_superamento is None):
        return err(400, "L'esame deve avere voto e data prima dell'approvazione del riconoscimento")

    exam.esito_riconoscimento = decision
    exam.nota_riconoscimento = note if note else None
    exam.data_decisione_riconoscimento = datetime.date.today()
    exam.valutato_da = current_user_id()
    db.session.commit()

    return ok({"exam": serializers.exam(exam), "applicationStatus": status_db2api(app)})
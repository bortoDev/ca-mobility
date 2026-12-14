"""
Helper condivisi dalle route: risposte JSON uniformi, lettura dei claim JWT,
controlli di autorizzazione e selezione del LA corrente

inoltre: 
Il database parla è in italiano (valori dei modelli: studente, creata, primo_semestre...),
ma il contratto API è identico a quello usato per il progetto ti taw in TypeScript, che usa l'inglese (student, created, first_semester...)
Qui sono raccolte le mappe di traduzione DB <-> API e la derivazione dello stato della pratica nello
stesso vocabolario del progetto taw. La traduzione avviene SOLO al confine (claim JWT,
serializer, parsing dei body); nel DB resta tutto in italiano per semplicità di gesitone. 

"""

import datetime
from flask import jsonify
from flask_jwt_extended import get_jwt, get_jwt_identity

from models import Application, LearningAgreement


# Valori del claim "role" del JWT e del contratto API (inglese, come nel TS).
ROLE_STUDENT = "student"
ROLE_COORD = "academic_coordinator"
ROLE_STAFF = "overseas_staff"

# Valori realmente memorizzati nel DB.
DBROLE_STUDENT = "studente"
DBROLE_COORD = "docente_referente"
DBROLE_STAFF = "ufficio_overseas"

ROLE_DB2API = {
    DBROLE_STUDENT: ROLE_STUDENT,
    DBROLE_COORD: ROLE_COORD,
    DBROLE_STAFF: ROLE_STAFF,
}
ROLE_API2DB = {v: k for k, v in ROLE_DB2API.items()}


PERIOD_DB2API = {
    "primo_semestre": "first_semester",
    "secondo_semestre": "second_semester",
    "anno_intero": "full_year",
}
PERIOD_API2DB = {v: k for k, v in PERIOD_DB2API.items()}


RECOG_DB2API = {"in_attesa": "pending", "approvato": "approved", "rifiutato": "rejected"}
RECOG_API2DB = {v: k for k, v in RECOG_DB2API.items()}


DECISION_DB2API = {"approvato": "approved", "rifiutato": "rejected", "in_attesa": "pending"}


# Mappatura campi del mapping esame: chiave modello (IT) -> chiave contratto (EN).
EXAM_INPUT_FIELDS = {
    "codice_estero": "foreingCourseCode",
    "titolo_estero": "foreingCourseTitle",
    "crediti_estero": "foreingCourseCredits",
    "codice_cafoscari": "homeCourseCode",
    "titolo_cafoscari": "homeCourseTitle",
    "crediti_cafoscari": "homeCourseCredits",
}


def err(code: int, message: str):
    return jsonify(error=True, errormessage=message), code


def ok(payload: dict | None = None, code: int = 200):
    body = {"error": False, "errormessage": ""}
    if payload:
        body.update(payload)
    return jsonify(body), code


# claim JWT "role" (ruolo in inglese, come da contratto API)
def current_role() -> str:
    """Ruolo (in inglese, come da claim JWT)."""
    return get_jwt().get("role")


def current_user_id() -> int:
    return int(get_jwt_identity())


# autorizzazione sulla pratica
def can_view_application(app: Application, role: str, uid: int) -> bool:
    """Lo staff vede tutto; lo studente solo le proprie; il docente solo quelle di cui e' referente."""
    if role == ROLE_STAFF:
        return True
    if role == ROLE_STUDENT:
        return app.id_utente == uid
    if role == ROLE_COORD:
        return app.id_docente == uid
    return False


# selezione del LA corrente (la "bozza" più recente, o l'ultima approvata se esiste) 
def latest_la(app: Application):
    """LA con la versione piu' alta (qualsiasi stato): la 'bozza' di lavoro corrente."""
    return app.learning_agreements.order_by(LearningAgreement.versione.desc()).first()


def effective_la(app: Application):
    """Ultimo LA approvato: l'accordo realmente in vigore."""
    return (
        app.learning_agreements.filter_by(stato="approvato")
        .order_by(LearningAgreement.versione.desc())
        .first()
    )

def editable_la(app: Application):
    """LA su cui lo studente può ancora intervenire sui mapping esame:
    l'ultima versione, ma solo se è una 'bozza' (piano in composizione, senza
    PDF) oppure 'in_attesa' (PDF caricato, ancora non valutato).
    Restituisce None se l'ultima versione è già approvata/rifiutata o se non
    esiste alcuna versione."""
    la = latest_la(app)
    return la if (la and la.stato in ("bozza", "in_attesa")) else None


def next_la_version(app: Application) -> int:
    last = latest_la(app)
    return (last.versione + 1) if last else 1


# 
def status_db2api(app: Application) -> str:
    s = app.stato
    if s == "creata":
        return "created"
    if s == "in_attesa_approvazione_la":
        la = effective_la(app)
        if la is not None:
            # Come nel backend TS: la pratica diventa 'learning_agreement_approved'
            # SOLO quando il documento LA e' approvato E ogni mapping esame e' stato
            # approvato dal docente (fase pre-partenza). Finche' restano esami da
            # approvare la pratica resta 'waiting_for_la_approval', cosi' il docente
            # puo' ancora approvare i mapping mancanti.
            esami = la.esami.all()
            if esami and all(e.esito_riconoscimento == "approvato" for e in esami):
                return "learning_agreement_approved"
            return "waiting_for_la_approval"
        last = latest_la(app)
        if last and last.stato == "in_attesa":
            return "waiting_for_la_approval"
        # LA rifiutato/in bozza/assente: lo studente deve (ri)caricare -> 'created', come nel TS
        return "created"
    if s == "pre_partenza_completata":
        return "pre_departure_completed"
    if s == "mobilita_in_corso":
        return "mobility_in_progress"
    if s == "in_riconoscimento_esami":
        la = effective_la(app)
        esami = la.esami.all() if la else []
        if esami and all(e.esito_riconoscimento == "approvato" for e in esami):
            return "exam_recognition_completed"
        return "under_exam_recognition"
    if s == "chiusa":
        return "closed"
    if s == "annullata":
        return "canceled"
    return s

def can_edit_exam_mappings(app: Application) -> bool:
    """True se lo studente può aggiungere/modificare/eliminare i mapping esame.
    Per contratto è ammesso solo negli stati API 'created' e
    'waiting_for_la_approval' (cioè prima dell'approvazione del LA)."""
    return status_db2api(app) in ("created", "waiting_for_la_approval")


def normalize_exam_mapping(m) -> dict | None:
    """Ritorna un dict con le chiavi del modello (IT) a partire da un mapping che
    può usare le chiavi italiane o gli alias inglesi del contratto.
    Ritorna None se manca anche un solo campo obbligatorio."""
    if not isinstance(m, dict):
        return None
    out = {}
    for it_key, en_key in EXAM_INPUT_FIELDS.items():
        v = m.get(it_key, m.get(en_key))
        if v is None or v == "":
            return None
        out[it_key] = v
    return out


# Converte 'YYYY-MM-DD' in datetime.date; solleva ValueError se non valida.
def parse_date(value: str):
    
    return datetime.date.fromisoformat(value)
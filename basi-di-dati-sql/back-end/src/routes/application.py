"""
Blueprint applications

GET   /api/applications              -> lista (filtrata per ruolo)
GET   /api/applications/<id>         -> dettaglio (autorizzati)
GET   /api/applications/<id>/documents -> storico documenti (LA versionati + ToR)
POST  /api/applications              -> crea (studente)
PATCH /api/applications/<id>/dates   -> date arrivo/partenza (studente owner)
PATCH /api/applications/<id>/pre-departure -> pre-partenza completata (ufficio_overseas)
PATCH /api/applications/<id>/close   -> chiude la pratica (ufficio_overseas)
PATCH /api/applications/<id>/cancel  -> annulla (studente owner / ufficio_overseas)

"""

import datetime
from flask import Blueprint, request, jsonify

from models import db, Application, User, Institution, LearningAgreement, Exam
from models.application import PERIODI_VALIDI
from utils.decorators import role_required
from utils.helpers import (
    current_role, current_user_id, can_view_application,
    effective_la, parse_date, err, ok, normalize_exam_mapping, status_db2api,
    ROLE_STUDENT, ROLE_COORD, ROLE_STAFF, DBROLE_COORD, PERIOD_API2DB,
)
from utils import serializers

application_bp = Blueprint("applications", __name__)


@application_bp.route("/", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def get_applications():
    """Elenco pratiche filtrato per ruolo: lo studente vede solo le proprie, il
    docente quelle di cui e' referente, l'ufficio Overseas le vede tutte."""
    role = current_role()
    uid = current_user_id()

    query = Application.query
    if role == ROLE_STUDENT:
        query = query.filter_by(id_utente=uid)
    elif role == ROLE_COORD:
        query = query.filter_by(id_docente=uid)
    # ufficio_overseas -> nessun filtro, vede tutto

    apps = query.all()
    return jsonify([serializers.application(a) for a in apps]), 200


@application_bp.route("/<int:id>", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def get_application_by_id(id):
    """Dettaglio completo di una singola pratica, se l'utente puo' vederla."""
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if not can_view_application(app, current_role(), current_user_id()):
        return err(403, "Non autorizzato a vedere questa pratica")
    return jsonify(serializers.application(app, full=True)), 200


@application_bp.route("/<int:id>/documents", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def get_application_documents(id):
    """Storico dei documenti: tutte le versioni di LA + l'eventuale Transcript."""
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if not can_view_application(app, current_role(), current_user_id()):
        return err(403, "Non autorizzato")
    documents = serializers.document_versions(app)
    documents.sort(key=lambda d: (d["documentType"], d["versionNumber"]))
    return ok({"documents": documents})


@application_bp.route("/", methods=["POST"])
@role_required("student")
def create_application():
    """Crea una nuova pratica (solo studente). Gli eventuali mapping esame iniziali
    vengono salvati in una BOZZA di Learning Agreement (versione 1, ancora senza PDF)."""
    data = request.get_json(silent=True) or {}

    # accetta chiavi italiane + alias inglesi del backend TS
    id_docente = data.get("id_docente") or data.get("docente") or data.get("coordinator")
    id_istituto = data.get("id_istituto") or data.get("istituto") or data.get("hostInstitution")
    anno = data.get("anno_accademico") or data.get("academicYear")
    periodo_in = data.get("periodo_previsto") or data.get("mobilityPeriod")
    # accetta sia i valori inglesi del TS sia quelli italiani del modello
    periodo = PERIOD_API2DB.get(periodo_in, periodo_in)

    if not id_docente or not id_istituto or not anno or not periodo:
        return err(400, "Campi obbligatori: coordinator, hostInstitution, academicYear, mobilityPeriod")

    if periodo not in PERIODI_VALIDI:
        return err(400, f"mobilityPeriod non valido (ammessi: {', '.join(PERIOD_API2DB)})")

    if len(anno) != 9 or anno[4] != "/":
        return err(400, "academicYear non valido (formato atteso 'YYYY/YYYY', es. '2025/2026')")

    # il docente deve esistere ed essere un docente referente
    docente = db.session.get(User, id_docente)
    if not docente or docente.ruolo != DBROLE_COORD:
        return err(400, "Il referente scelto non e' un docente referente valido")

    if int(id_docente) == current_user_id():
        return err(400, "Lo studente non puo' essere anche il proprio docente referente")

    # l'istituto deve esistere (lista predefinita gestita dall'ufficio Overseas)
    if not db.session.get(Institution, id_istituto):
        return err(400, "Istituto ospitante non trovato")

    # examMappings opzionali (come da contratto CreateApplication): vengono validati
    # PRIMA di toccare il DB, così un mapping incompleto non lascia righe a metà.
    raw_mappings = data.get("examMappings")
    normalized_mappings = None
    if raw_mappings is not None:
        if not isinstance(raw_mappings, list):
            return err(400, "examMappings deve essere un array")
        normalized_mappings = []
        for m in raw_mappings:
            nm = normalize_exam_mapping(m)
            if nm is None:
                return err(400, "Ogni examMapping deve contenere tutti i campi richiesti")
            try:
                nm["crediti_estero"] = int(nm["crediti_estero"])
                nm["crediti_cafoscari"] = int(nm["crediti_cafoscari"])
            except (TypeError, ValueError):
                return err(400, "I crediti devono essere numeri interi")
            if nm["crediti_estero"] <= 0 or nm["crediti_cafoscari"] <= 0:
                return err(400, "I crediti devono essere maggiori di zero")
            normalized_mappings.append(nm)

    app = Application(
        id_utente=current_user_id(),
        id_docente=id_docente,
        id_istituto=id_istituto,
        anno_accademico=anno,
        periodo_previsto=periodo,
        stato="creata",
    )
    db.session.add(app)
    db.session.flush()  # serve l'id pratica per agganciare l'eventuale bozza di LA

    # Se sono stati forniti dei mapping iniziali, li salviamo in una BOZZA di LA
    # (versione 1, senza PDF): la pratica resta 'creata'/'created', l'upload del
    # documento promuoverà la bozza a 'in_attesa'.
    if normalized_mappings:
        la = LearningAgreement(
            id_pratica=app.id,
            versione=1,
            file_path=None,
            file_name=None,
            stato="bozza",
        )
        db.session.add(la)
        db.session.flush()
        for nm in normalized_mappings:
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
    # stessa forma del TS: { error, errormessage, id, application }
    return ok({"id": app.id, "application": serializers.application(app, full=True)}, 201)


@application_bp.route("/<int:id>/dates", methods=["PATCH"])
@role_required("student")
def update_application_dates(id):
    """Aggiorna le date effettive di arrivo/partenza. La prima data di arrivo fa
    passare la pratica da 'pre_partenza_completata' a 'mobilita_in_corso'.
    Solo lo studente proprietario."""
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if app.id_utente != current_user_id():
        return err(403, "Solo lo studente proprietario puo' aggiornare le date")

    data = request.get_json(silent=True) or {}
    arrivo_raw = data.get("data_arrivo_effettiva") or data.get("actualArrivalDate")
    partenza_raw = data.get("data_partenza_effettiva") or data.get("actualDepartureDate")

    if not arrivo_raw and not partenza_raw:
        return err(400, "E' richiesta almeno una data")

    # le date si inseriscono entrando/durante la mobilita'
    if app.stato not in ("pre_partenza_completata", "mobilita_in_corso", "in_riconoscimento_esami"):
        return err(400, f"Impossibile aggiornare le date nello stato '{app.stato}'")

    try:
        arrivo = parse_date(arrivo_raw) if arrivo_raw else app.data_arrivo_effettiva
        partenza = parse_date(partenza_raw) if partenza_raw else app.data_partenza_effettiva
    except ValueError:
        return err(400, "Formato data non valido (atteso YYYY-MM-DD)")

    # per entrare in 'mobilita_in_corso' la data di arrivo e' obbligatoria
    if app.stato == "pre_partenza_completata" and not arrivo:
        return err(400, "La data di arrivo e' obbligatoria per avviare la mobilita'")

    if arrivo and partenza and arrivo > partenza:
        return err(400, "La data di arrivo non puo' essere successiva alla partenza")

    app.data_arrivo_effettiva = arrivo
    app.data_partenza_effettiva = partenza
    if app.stato == "pre_partenza_completata":
        app.stato = "mobilita_in_corso"

    db.session.commit()
    # il TS risponde con l'oggetto pratica aggiornato (nudo)
    return jsonify(serializers.application(app, full=True)), 200


@application_bp.route("/<int:id>/pre-departure", methods=["PATCH"])
@role_required("overseas_staff")
def mark_pre_departure_complete(id):
    """L'ufficio Overseas registra che la fase pre-partenza e' completa (ammesso
    solo a Learning Agreement ed esami gia' approvati). Tiene traccia di chi/quando."""
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")

    # Come nel TS la pre-partenza si registra solo quando la pratica e' nello stato
    # 'learning_agreement_approved': cioe' il documento LA approvato E tutti i mapping
    # esame approvati dal docente referente (fase pre-partenza).
    if status_db2api(app) != "learning_agreement_approved":
        return err(400, "La pratica deve essere in stato 'learning_agreement_approved' "
                        "(Learning Agreement approvato e tutti i mapping esame approvati)")

    app.stato = "pre_partenza_completata"
    app.pre_partenza_completata_da = current_user_id()
    app.pre_partenza_completata_at = datetime.date.today()
    db.session.commit()
    return ok({"application": serializers.application(app, full=True)})


@application_bp.route("/<int:id>/close", methods=["PATCH"])
@role_required("overseas_staff")
def close_application(id):
    """L'ufficio chiude la pratica. Possibile solo con Transcript caricato, date di
    arrivo/partenza presenti e tutti gli esami del LA in vigore riconosciuti.
    Le stesse condizioni sono ribadite anche da un trigger sul database."""
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")

    if app.stato != "in_riconoscimento_esami":
        return err(400, "La pratica deve essere in stato 'in_riconoscimento_esami' per essere chiusa")

    # il Transcript of Records deve essere stato caricato
    if app.transcript is None:
        return err(400, "Il Transcript of Records deve essere caricato prima della chiusura")

    # tutte le date devono essere presenti (vincolo del modello per lo stato 'chiusa')
    if not app.data_arrivo_effettiva or not app.data_partenza_effettiva:
        return err(400, "Date di arrivo e partenza obbligatorie prima della chiusura")

    # tutti gli esami del LA in vigore devono essere approvati
    la = effective_la(app)
    esami = la.esami.all() if la else []
    if not esami or not all(e.esito_riconoscimento == "approvato" for e in esami):
        return err(400, "Tutti gli esami devono essere approvati prima della chiusura")

    app.stato = "chiusa"
    app.chiusa_da = current_user_id()
    app.chiusa_at = datetime.date.today()
    db.session.commit()
    return ok({"application": serializers.application(app, full=True)})


@application_bp.route("/<int:id>/cancel", methods=["PATCH"])
@role_required("student", "overseas_staff")
def cancel_application(id):
    """Annulla una pratica. Lo studente puo' farlo solo prima della partenza
    (stati 'creata' / 'in_attesa_approvazione_la'); l'ufficio in qualsiasi momento,
    azzerando le date come richiesto dal vincolo del modello sullo stato 'annullata'."""
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")

    role = current_role()
    if role == ROLE_STUDENT and app.id_utente != current_user_id():
        return err(403, "Non autorizzato")

    if app.stato in ("chiusa", "annullata"):
        return err(400, f"La pratica e' gia' '{app.stato}'")

    # lo studente puo' annullare solo prima dell'inizio della mobilita'
    if role == ROLE_STUDENT and app.stato not in ("creata", "in_attesa_approvazione_la"):
        return err(400, f"Uno studente non puo' annullare una pratica nello stato '{app.stato}'")

    # il vincolo del modello impone data_arrivo NULL per 'annullata':
    # se la mobilita' era gia' iniziata, solo lo staff arriva qui e azzeriamo le date
    data = request.get_json(silent=True) or {}
    app.data_arrivo_effettiva = None
    app.data_partenza_effettiva = None
    app.stato = "annullata"
    app.cancellazione_da = current_user_id()
    app.cancellazione_at = datetime.date.today()
    app.cancellazione_motivazione = data.get("cancelReason") or data.get("cancellazione_motivazione")
    db.session.commit()
    return ok({"application": serializers.application(app)})
"""
Serializzatori: convertono i dati delle api nello STESSO shape
JSON prodotto dal backend TypeScript/Mongo per il progetto di taw (chiavi inglesi, struttura piatta), secondo il contratto openapi creato.
in modo che lo stesso frontend funzioni invariato su entrambi i backend dei due progetti.
"""

from models import LearningAgreement
from utils.helpers import (
    ROLE_DB2API, PERIOD_DB2API, RECOG_DB2API, DECISION_DB2API,
    status_db2api, effective_la, latest_la,
)


def _iso(value):
    return value.isoformat() if value else None


# utente
def user_public(u):
    if u is None:
        return None
    return {
        "_id": u.id,
        "id": u.id,
        "name": u.nome,
        "surname": u.cognome,
        "mail": u.email,
        "role": ROLE_DB2API.get(u.ruolo, u.ruolo),
        "department": u.dipartimento,
        "studentID": u.matricola,
        # presente del contratto API ma non presente per questo progetto (solo per taw lo usiamo) teniamo null 
        "degreeProgram": None,
    }


# istituto
def institution(i):
    if i is None:
        return None
    return {
        "_id": i.id,
        "id": i.id,
        "name": i.nome,
        "country": i.paese,
        "city": i.citta,
        "website": i.sito_web,
    }


# mapping esame
def exam(e):
    return {
        "_id": e.id,
        "id": e.id,
        "foreingCourseCode": e.codice_estero,
        "foreingCourseTitle": e.titolo_estero,
        "foreingCourseCredits": e.crediti_estero,
        "homeCourseCode": e.codice_cafoscari,
        "homeCourseTitle": e.titolo_cafoscari,
        "homeCourseCredits": e.crediti_cafoscari,
        "gradeObtained": None if e.voto_ottenuto is None else str(e.voto_ottenuto),
        "examDate": _iso(e.data_superamento),
        "recognitionDecision": RECOG_DB2API.get(e.esito_riconoscimento, e.esito_riconoscimento),
        "recognitionNote": e.nota_riconoscimento,
        "recognitionDate": _iso(e.data_decisione_riconoscimento) if hasattr(e, "data_decisione_riconoscimento") else None,
        "recognitionReviewedBy": e.valutato_da,
        "lode": e.lode,
    }


# documenti
def _doc_from_la(la, uploader):
    return {
        "_id": f"la-{la.id}",
        "id": f"la-{la.id}",
        "filePath": la.file_path,
        "fileName": la.file_name,
        "documentType": "learning_agreement",
        "versionNumber": la.versione,
        "uploadedBy": uploader,
        "uploadedAt": _iso(la.data_caricamento),
    }


def _doc_from_transcript(t, uploader):
    return {
        "_id": f"tor-{t.id}",
        "id": f"tor-{t.id}",
        "filePath": t.file_path,
        "fileName": t.file_name,
        "documentType": "transcript_of_records",
        "versionNumber": 1,
        "uploadedBy": uploader,
        "uploadedAt": _iso(t.data_caricamento),
    }


def document_versions(a):
    # uploadedBy viene "popolato" con l'oggetto utente (come fa il populate di Mongoose
    # nel backend TS), cosi' lo storico documenti del frontend mostra nome e cognome
    uploader = user_public(a.studente)
    docs = []
    for la in a.learning_agreements.order_by(LearningAgreement.versione).all():
        # Le bozze (mapping in composizione senza PDF caricato) non sono documenti:
        # entrano nello storico solo dopo l'upload del file.
        if la.file_path:
            docs.append(_doc_from_la(la, uploader))
    if a.transcript:
        docs.append(_doc_from_transcript(a.transcript, uploader))
    return docs


# review del LA
def la_review_entry(la):
    return {
        "_id": la.id,
        "id": la.id,
        "documentVersionId": f"la-{la.id}",
        "decision": DECISION_DB2API.get(la.stato, la.stato),
        "motivation": la.motivazione_rifiuto,
        "reviewedBy": None,
        "reviewedAt": _iso(la.data_decisione),
    }


# modifica LA 
def la_modification_entry(la):
    return {
        "_id": la.id,
        "id": la.id,
        "description": la.descrizione_modifica,
        "status": DECISION_DB2API.get(la.stato, la.stato),
        "newDocumentVersionId": f"la-{la.id}",
        "previousExamMappings": [exam(e) for e in la.esami.all()],
        "proposedBy": la.proposto_da,        # non tracciato a livello di colonna
        "reviewedBy": la.revisionato_da,        # non tracciato a livello di colonna
        "proposedAt": _iso(la.data_caricamento),
        "reviewedAt": _iso(la.data_decisione),
        "motivation": la.motivazione_rifiuto,
    }


# LA grezzo
def learning_agreement(la, with_exams=False):
    return la_modification_entry(la)


# pratica di mobilità
def application(a, full=False):
    versioni = a.learning_agreements.order_by(LearningAgreement.versione).all()

    # examMappings "corrente": gli esami del LA in vigore, o dell'ultima versione
    cur_la = effective_la(a) or latest_la(a)
    exam_mappings = [exam(e) for e in cur_la.esami.all()] if cur_la else []

    la_reviews = [la_review_entry(la) for la in versioni if la.stato in ("approvato", "rifiutato")]
    la_mods = [la_modification_entry(la) for la in versioni if la.descrizione_modifica]

    return {
        "_id": a.id,
        "id": a.id,
        "student": user_public(a.studente),
        "coordinator": user_public(a.docente),
        "hostInstitution": institution(a.istituto),
        "academicYear": a.anno_accademico,
        "mobilityPeriod": PERIOD_DB2API.get(a.periodo_previsto, a.periodo_previsto),
        "status": status_db2api(a),
        "examMappings": exam_mappings,
        "documentVersions": document_versions(a),
        "laReviews": la_reviews,
        "laModifications": la_mods,
        "preDepartureCompletedAt": a.pre_partenza_completata_at.isoformat() if a.pre_partenza_completata_at else None,
        "preDepartureCompletedBy": a.pre_partenza_completata_da,
        "actualArrivalDate": _iso(a.data_arrivo_effettiva),
        "actualDepartureDate": _iso(a.data_partenza_effettiva),
        "closedAt": chiusa_at.isoformat() if (chiusa_at := a.chiusa_at) else None,
        "closedBy": a.chiusa_da,
        "canceledAt": a.cancellazione_at.isoformat() if a.cancellazione_at else None,
        "canceledBy": a.cancellazione_da,
        "cancelReason": a.cancellazione_motivazione,
    }


# transcript
def transcript(t):
    if t is None:
        return None
    return {
        "_id": t.id,
        "id": t.id,
        "fileName": t.file_name,
        "uploadedAt": _iso(t.data_caricamento),
        "documentType": "transcript_of_records",
    }
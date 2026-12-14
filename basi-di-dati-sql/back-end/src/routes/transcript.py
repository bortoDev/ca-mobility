"""
Blueprint Transcript of Record 

POST /api/applications/<id>/transcript -> upload del ToR (studente owner)
GET  /api/applications/<id>/transcript -> scarica l'ultima versione (autorizzati)

"""

import os
import datetime
from flask import Blueprint, request, send_file

from models import db, Application, Transcript
from utils.decorators import role_required
from utils.helpers import (
    current_role, current_user_id, can_view_application,
    effective_la, latest_la, err, ok,
)
from utils import serializers
from utils.files import save_upload, delete_file

transcript_bp = Blueprint("transcript", __name__)

# stati in cui e' consentito caricare il ToR
_ALLOWED = ("mobilita_in_corso", "in_riconoscimento_esami")


@transcript_bp.route("/", methods=["POST"])
@role_required("student")
def upload_transcript(id):
    """Carica (o sostituisce, vista la relazione 1:1) il Transcript della pratica.
    Se la mobilita' era ancora in corso fa partire la fase di riconoscimento esami.
    Solo lo studente proprietario."""
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if app.id_utente != current_user_id():
        return err(403, "Solo lo studente proprietario puo' caricare il ToR")

    if app.stato not in _ALLOWED:
        return err(400, f"Impossibile caricare il ToR nello stato '{app.stato}' "
                        f"(atteso uno tra {list(_ALLOWED)})")

    file = request.files.get("file")
    try:
        saved_path = save_upload(file, app.id, "transcripts")
    except ValueError as e:
        return err(400, str(e))

    if app.transcript:
        # sostituisce il ToR esistente (relazione 1:1)
        delete_file(app.transcript.file_path)
        app.transcript.file_path = saved_path
        app.transcript.file_name = file.filename
        app.transcript.data_caricamento = datetime.date.today()
    else:
        db.session.add(Transcript(
            id_pratica=app.id,
            file_path=saved_path,
            file_name=file.filename,
            data_caricamento=datetime.date.today(),
        ))

    # avvia la fase di riconoscimento esami se eravamo ancora in mobilita'
    if app.stato == "mobilita_in_corso":
        app.stato = "in_riconoscimento_esami"

        # Come nel backend TS: entrando nella fase di riconoscimento le approvazioni
        # del MAPPING fatte prima della partenza vengono azzerate, cosi' il docente
        # ri-approva ogni esame insieme al voto ora disponibile nel Transcript
        # (riconoscimento finale). Il voto eventualmente gia' inserito resta.
        la = effective_la(app) or latest_la(app)
        if la:
            for e in la.esami.all():
                e.esito_riconoscimento = "in_attesa"
                e.nota_riconoscimento = None
                e.data_decisione_riconoscimento = None
                e.valutato_da = None

    db.session.commit()
    return ok({"application": serializers.application(app, full=True)})


@transcript_bp.route("/", methods=["GET"])
@role_required("student", "academic_coordinator", "overseas_staff")
def get_transcript(id):
    """Scarica il PDF del Transcript. Accessibile a chi puo' vedere la pratica."""
    app = db.session.get(Application, id)
    if not app:
        return err(404, "Pratica non trovata")
    if not can_view_application(app, current_role(), current_user_id()):
        return err(403, "Non autorizzato")

    t = app.transcript
    if not t:
        return err(404, "Nessun Transcript caricato")
    if not os.path.exists(t.file_path):
        return err(404, "File non trovato su disco")

    return send_file(os.path.abspath(t.file_path),
                     mimetype="application/pdf",
                     as_attachment=False,
                     download_name=t.file_name or "transcript.pdf")
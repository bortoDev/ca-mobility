"""
Gestione degli upload (Learning Agreement e Transcript of Records).

I file accettati sono solo PDF. Vengono salvati su disco sotto UPLOAD_FOLDER,
in una sottocartella per tipo, con un nome univoco basato su id pratica + timestamp.
È l'equivalente della configurazione multer del backend TypeScript.
"""

import os
import time
from werkzeug.utils import secure_filename
from flask import current_app


# funzione per controllare se il file ha un'estensione ammessa (PDF)
def allowed_file(filename: str) -> bool:
    if not filename or "." not in filename:
        return False
    ext = filename.rsplit(".", 1)[1].lower()
    return ext in current_app.config["ALLOWED_EXTENSIONS"]

def save_upload(file_storage, application_id, subdir: str) -> str:
    """Salva il file caricato e ritorna il path su disco.
    file_storage   -> oggetto werkzeug FileStorage (request.files['file'])
    application_id -> id della pratica, usato per costruire il nome univoco
    subdir         -> 'learning_agreements' oppure 'transcripts'
    Solleva ValueError se il file manca o non e' un PDF valido."""
    if file_storage is None or not file_storage.filename:
        raise ValueError("Nessun file caricato")

    if not allowed_file(file_storage.filename):
        raise ValueError("Sono ammessi solo file PDF")

    # Controllo aggiuntivo sul mimetype dichiarato dal client
    if file_storage.mimetype != "application/pdf":
        raise ValueError("Sono ammessi solo file PDF")

    upload_root = current_app.config["UPLOAD_FOLDER"]
    dest_dir = os.path.join(upload_root, subdir)
    os.makedirs(dest_dir, exist_ok=True)

    ext = os.path.splitext(secure_filename(file_storage.filename))[1] or ".pdf"
    unique_name = f"{application_id}_{int(time.time() * 1000)}{ext}"
    abs_path = os.path.join(dest_dir, unique_name)

    file_storage.save(abs_path)
    return abs_path

def delete_file(path: str) -> None:
    """Elimina un file dal disco ignorando eventuali errori (best effort)."""
    try:
        if path and os.path.exists(path):
            os.remove(path)
    except OSError:
        pass
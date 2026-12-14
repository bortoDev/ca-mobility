"""
Popola il DB con lo STESSO dataset del seedDb TypeScript/Mongo del progetto taw,
adattato al modello relazionale (stati/valori in italiano, voti interi 18-31,
crediti interi) cosi' che lo stesso frontend funzioni invariato su entrambi i backend.

Obiettivo: un dataset COMPLETO e REALISTICO con almeno una pratica parcheggiata in
OGNI stato del ciclo di vita, piu' i casi speciali richiesti dalla consegna:
  - LA rifiutato e poi ricaricato (storico documenti)
  - una proposta di modifica del LA PENDENTE (da valutare live)
  - una modifica del LA APPROVATA mantenuta nello storico
  - un riconoscimento esame RIFIUTATO con motivazione
  - una cancellazione da parte dello studente e una da parte dell'ufficio Overseas

I documenti (LA e ToR) vengono materializzati su disco come VERI PDF copiati dai
template in src/seed_assets/, con la stessa convenzione di naming usata dalle route
di upload, cosi' sono scaricabili da GET .../learning_agreement e .../transcript.

Viene eseguito solo se il DB e' vuoto (nessun utente presente).
"""

import os
import time
import shutil
from datetime import date

from flask import current_app

from models import db, User, Institution, Application, LearningAgreement, Exam, Transcript
from utils.security import hash_password


# ── materializzazione documenti seed (VERI PDF su disco) ─────────────────────
_SEED_ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "seed_assets")
_ASSET_FILE = {
    "learning_agreements": "learning_agreement.pdf",
    "transcripts": "transcript_of_records.pdf",
}
_doc_seq = 0  # contatore per nomi file univoci


def _seed_doc(pratica_id, subdir, version, uploaded_at):
    """
    Copia il PDF template nella cartella uploads/<subdir> con un nome univoco
    "<id_pratica>_<timestamp>.pdf" (come le route di upload a runtime) e ritorna
    (file_path_assoluto, file_name_originale).
    """
    global _doc_seq
    _doc_seq += 1
    src = os.path.join(_SEED_ASSETS, _ASSET_FILE[subdir])
    dest_dir = os.path.join(current_app.config["UPLOAD_FOLDER"], subdir)
    os.makedirs(dest_dir, exist_ok=True)
    ms = int(time.mktime(uploaded_at.timetuple()) * 1000) + _doc_seq
    dest = os.path.join(dest_dir, f"{pratica_id}_{ms}.pdf")
    if os.path.exists(src):
        shutil.copyfile(src, dest)
    else:
        # fallback: PDF minimo valido cosi' il download funziona comunque
        with open(dest, "wb") as f:
            f.write(b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n")
    label = "learning_agreement" if subdir == "learning_agreements" else "transcript_of_records"
    return dest, f"{label}_v{version}.pdf"


def _print_credentials():
    print("Test credentials:")
    print("  [overseas_staff] roberto.ferrari@unive.it     -> staff123")
    print("  [overseas_staff] marco.bianchi@unive.it       -> staff123")
    print("  [coordinator]    elena.martinelli@unive.it    -> coord123")
    print("  [coordinator]    paolo.colombo@unive.it       -> coord123")
    print("  [coordinator]    anna.greco@unive.it          -> coord123")
    print("  [student]        mario.rossi@stud.unive.it      -> student123")
    print("  [student]        giulia.bianchi@stud.unive.it   -> student123")
    print("  [student]        luca.verdi@stud.unive.it       -> student123")
    print("  [student]        sara.neri@stud.unive.it        -> student123")
    print("  [student]        x.li@stud.unive.it             -> student123")
    print("  [student]        francesca.romano@stud.unive.it -> student123")
    print("  [student]        davide.costa@stud.unive.it     -> student123")


def seed_db():
    if User.query.first():
        print("Database already seeded, skipping.")
        _print_credentials()
        return

    print("Starting database seeding...")

    # ── ISTITUTI PARTNER (lista predefinita gestita dall'ufficio Overseas) ──
    xjtlu     = Institution(nome="Xi'an Jiaotong-Liverpool University", paese="China",       citta="Suzhou",    sito_web="https://www.xjtlu.edu.cn")
    tum       = Institution(nome="Technical University of Munich",       paese="Germany",     citta="Munich",    sito_web="https://www.tum.de")
    uppsala   = Institution(nome="Uppsala University",                   paese="Sweden",      citta="Uppsala",   sito_web="https://www.uu.se")
    leuven    = Institution(nome="KU Leuven",                            paese="Belgium",     citta="Leuven",    sito_web="https://www.kuleuven.be")
    lisbon    = Institution(nome="University of Lisbon",                 paese="Portugal",    citta="Lisbon",    sito_web="https://www.ulisboa.pt")
    sorbonne  = Institution(nome="Sorbonne Université",                  paese="France",      citta="Paris",     sito_web="https://www.sorbonne-universite.fr")
    barcelona = Institution(nome="Universitat de Barcelona",            paese="Spain",       citta="Barcelona", sito_web="https://www.ub.edu")
    amsterdam = Institution(nome="University of Amsterdam",              paese="Netherlands", citta="Amsterdam", sito_web="https://www.uva.nl")
    dublin    = Institution(nome="Trinity College Dublin",              paese="Ireland",     citta="Dublin",    sito_web="https://www.tcd.ie")

    db.session.add_all([xjtlu, tum, uppsala, leuven, lisbon, sorbonne, barcelona, amsterdam, dublin])
    db.session.flush()
    print("Created 9 host institutions")

    # ── UTENTI ──────────────────────────────────────────────────────────────
    staff  = User(nome="Roberto", cognome="Ferrari", email="roberto.ferrari@unive.it",
                  password_hash=hash_password("staff123"), salt="", ruolo="ufficio_overseas")
    staff2 = User(nome="Marco",   cognome="Bianchi", email="marco.bianchi@unive.it",
                  password_hash=hash_password("staff123"), salt="", ruolo="ufficio_overseas")

    coord1 = User(nome="Elena", cognome="Martinelli", email="elena.martinelli@unive.it",
                  password_hash=hash_password("coord123"), salt="", ruolo="docente_referente", dipartimento="Computer Science")
    coord2 = User(nome="Paolo", cognome="Colombo", email="paolo.colombo@unive.it",
                  password_hash=hash_password("coord123"), salt="", ruolo="docente_referente", dipartimento="Engineering")
    coord3 = User(nome="Anna", cognome="Greco", email="anna.greco@unive.it",
                  password_hash=hash_password("coord123"), salt="", ruolo="docente_referente", dipartimento="Economics")

    s1 = User(nome="Mario",     cognome="Rossi",   email="mario.rossi@stud.unive.it",      password_hash=hash_password("student123"), salt="", ruolo="studente", matricola="VR100001")
    s2 = User(nome="Giulia",    cognome="Bianchi", email="giulia.bianchi@stud.unive.it",   password_hash=hash_password("student123"), salt="", ruolo="studente", matricola="VR100002")
    s3 = User(nome="Luca",      cognome="Verdi",   email="luca.verdi@stud.unive.it",       password_hash=hash_password("student123"), salt="", ruolo="studente", matricola="VR100003")
    s4 = User(nome="Sara",      cognome="Neri",    email="sara.neri@stud.unive.it",        password_hash=hash_password("student123"), salt="", ruolo="studente", matricola="VR100004")
    s5 = User(nome="Xiao",      cognome="Li",      email="x.li@stud.unive.it",             password_hash=hash_password("student123"), salt="", ruolo="studente", matricola="VR100005")
    s6 = User(nome="Francesca", cognome="Romano",  email="francesca.romano@stud.unive.it", password_hash=hash_password("student123"), salt="", ruolo="studente", matricola="VR100006")
    s7 = User(nome="Davide",    cognome="Costa",   email="davide.costa@stud.unive.it",     password_hash=hash_password("student123"), salt="", ruolo="studente", matricola="VR100007")

    db.session.add_all([staff, staff2, coord1, coord2, coord3, s1, s2, s3, s4, s5, s6, s7])
    db.session.flush()
    print("Created users (2 overseas staff, 3 coordinators, 7 students)")

    # ── helper locali ────────────────────────────────────────────────────────
    def make_app(student, coord, inst, year, period, stato, **kw):
        a = Application(id_utente=student.id, id_docente=coord.id, id_istituto=inst.id,
                        anno_accademico=year, periodo_previsto=period, stato=stato, **kw)
        db.session.add(a)
        db.session.flush()
        return a

    def make_la(app, version, uploaded_at, stato, *, with_file=True, descrizione=None,
                data_decisione=None, motivazione=None, proposto_da=None, revisionato_da=None):
        if with_file:
            path, name = _seed_doc(app.id, "learning_agreements", version, uploaded_at)
        else:
            path, name = None, None
        la = LearningAgreement(
            id_pratica=app.id, versione=version, file_path=path, file_name=name,
            data_caricamento=uploaded_at, stato=stato, descrizione_modifica=descrizione,
            data_decisione=data_decisione, motivazione_rifiuto=motivazione,
            proposto_da=proposto_da, revisionato_da=revisionato_da,
        )
        db.session.add(la)
        db.session.flush()
        return la

    def add_exam(la, fc, ft, fcr, hc, ht, hcr, *, voto=None, data_sup=None,
                 esito="in_attesa", nota=None, data_dec=None, valutato_da=None):
        db.session.add(Exam(
            id_la=la.id, codice_estero=fc, titolo_estero=ft, crediti_estero=fcr,
            codice_cafoscari=hc, titolo_cafoscari=ht, crediti_cafoscari=hcr,
            voto_ottenuto=voto, data_superamento=data_sup, esito_riconoscimento=esito,
            nota_riconoscimento=nota, data_decisione_riconoscimento=data_dec, valutato_da=valutato_da,
        ))

    def add_transcript(app, uploaded_at):
        path, name = _seed_doc(app.id, "transcripts", 1, uploaded_at)
        db.session.add(Transcript(id_pratica=app.id, file_path=path, file_name=name, data_caricamento=uploaded_at))

    NOTE_PRE = "Mappatura approvata in fase pre-partenza."
    NOTE_OK = "Riconoscimento approvato."

    # ════════════════════════════════════════════════════════════════════════
    # PRATICHE — una (o piu') per ogni stato del ciclo di vita
    # ════════════════════════════════════════════════════════════════════════

    # ── (1) created — entry point vuoto: Mario costruisce la mappatura e carica il LA live.
    make_app(s1, coord1, tum, "2025/2026", "secondo_semestre", "creata")

    # ── (2) waiting_for_la_approval (fresco) — Giulia @ Uppsala, ref. Elena.
    #        LA caricato, 3 esami in attesa: Elena puo' approvare LA e ogni mapping.
    p2 = make_app(s2, coord1, uppsala, "2025/2026", "primo_semestre", "in_attesa_approvazione_la")
    la2 = make_la(p2, 1, date(2025, 10, 5), "in_attesa")
    add_exam(la2, "1DT060", "Algorithms and Data Structures", 8, "CT0204", "Algoritmi e Strutture Dati", 6)
    add_exam(la2, "1DT072", "Computer Networks",              5, "CT0301", "Reti di Calcolatori",         6)
    add_exam(la2, "1DL340", "Distributed Systems",            8, "CT0658", "Sistemi Distribuiti",         6)

    # ── (3) waiting_for_la_approval dopo un RIFIUTO — Luca @ Sorbonne, ref. Elena.
    #        LA v1 rifiutato (con motivazione), v2 ricaricato e in attesa.
    p3 = make_app(s3, coord1, sorbonne, "2025/2026", "secondo_semestre", "in_attesa_approvazione_la")
    make_la(p3, 1, date(2025, 10, 12), "rifiutato", data_decisione=date(2025, 10, 15), revisionato_da=coord1.id,
            motivazione='Il corso "Cryptography" non copre i contenuti minimi richiesti: si richiede una '
                        'mappatura alternativa o un programma aggiornato.')
    la3v2 = make_la(p3, 2, date(2025, 10, 20), "in_attesa",
                    descrizione="Sostituito il corso non equivalente con una mappatura aggiornata.", proposto_da=s3.id)
    add_exam(la3v2, "LU3IN001", "Cryptography",      6, "CT0539", "Crittografia",      6)
    add_exam(la3v2, "LU3IN025", "Operating Systems", 6, "CT0361", "Sistemi Operativi", 6)

    # ── (4) learning_agreement_approved — Sara @ KU Leuven, ref. Paolo.
    #        LA approvato e tutti gli esami approvati (pre-partenza): l'ufficio puo' segnare la pre-partenza.
    p4 = make_app(s4, coord2, leuven, "2025/2026", "anno_intero", "in_attesa_approvazione_la")
    la4 = make_la(p4, 1, date(2025, 9, 20), "approvato", data_decisione=date(2025, 9, 28), revisionato_da=coord2.id)
    add_exam(la4, "H02A4A", "Advanced Databases",          6, "CT0371", "Basi di Dati",             6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 9, 28), valutato_da=coord2.id)
    add_exam(la4, "H05N0A", "Machine Learning",            6, "CT0602", "Apprendimento Automatico", 6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 9, 28), valutato_da=coord2.id)
    add_exam(la4, "H09B1A", "Statistics for Data Science", 6, "CT0613", "Statistica",               6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 9, 28), valutato_da=coord2.id)

    # ── (5) pre_departure_completed — Mario @ Lisbon, ref. Paolo.
    #        Lo studente puo' ora inserire le date effettive di arrivo/partenza.
    p5 = make_app(s1, coord2, lisbon, "2025/2026", "secondo_semestre", "pre_partenza_completata",
                  pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2025, 11, 15))
    la5 = make_la(p5, 1, date(2025, 10, 1), "approvato", data_decisione=date(2025, 10, 10), revisionato_da=coord2.id)
    add_exam(la5, "CC2006", "Database Systems", 6, "CT0371", "Basi di Dati",   6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 11, 10), valutato_da=coord2.id)
    add_exam(la5, "CC3001", "Web Technologies", 6, "CT0440", "Tecnologie Web", 6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 11, 10), valutato_da=coord2.id)

    # ── (6) mobility_in_progress (nessuna modifica pendente) — Giulia @ TUM, ref. Elena.
    p6 = make_app(s2, coord1, tum, "2024/2025", "secondo_semestre", "mobilita_in_corso",
                  pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2025, 2, 1),
                  data_arrivo_effettiva=date(2025, 2, 10))
    la6 = make_la(p6, 1, date(2025, 1, 10), "approvato", data_decisione=date(2025, 1, 18), revisionato_da=coord1.id)
    add_exam(la6, "IN2003", "Software Engineering", 6, "CT0442", "Ingegneria del Software", 6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 1, 18), valutato_da=coord1.id)
    add_exam(la6, "IN2107", "Cloud Computing",      5, "CT0372", "Cloud Computing",         6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 1, 18), valutato_da=coord1.id)

    # ── (7) mobility_in_progress con una MODIFICA del LA PENDENTE — Mario @ TUM, ref. Elena.
    #        Mostra il flusso "durante la mobilita' -> modifica il LA": la v1 approvata resta
    #        in vigore (mapping precedente), la v2 in attesa porta la proposta da valutare.
    p7 = make_app(s1, coord1, tum, "2024/2025", "secondo_semestre", "mobilita_in_corso",
                  pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2025, 2, 1),
                  data_arrivo_effettiva=date(2025, 2, 12))
    la7v1 = make_la(p7, 1, date(2025, 1, 8), "approvato", data_decisione=date(2025, 1, 15), revisionato_da=coord1.id)
    add_exam(la7v1, "IN2222", "Computer Graphics", 6, "CT0463", "Computer Grafica", 6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 1, 20), valutato_da=coord1.id)
    la7v2 = make_la(p7, 2, date(2025, 3, 15), "in_attesa", proposto_da=s1.id,
                    descrizione='Sostituzione di "Computer Graphics" con "Advanced Computer Graphics" e aggiunta '
                                'di "Virtual & Augmented Reality", come da nuovo Learning Agreement allegato.')
    add_exam(la7v2, "IN2375", "Advanced Computer Graphics",  8, "CT0463", "Computer Grafica", 6)
    add_exam(la7v2, "IN2381", "Virtual & Augmented Reality", 6, "CT0464", "Realtà Virtuale",  6)

    # ── (8) under_exam_recognition — Luca @ KU Leuven, ref. Paolo.
    #        ToR caricato, voti inseriti. Un esame gia' approvato, uno RIFIUTATO (con
    #        motivazione), uno ancora PENDENTE: Paolo puo' riconoscere quello pendente live.
    p8 = make_app(s3, coord2, leuven, "2023/2024", "primo_semestre", "in_riconoscimento_esami",
                  pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2023, 9, 20),
                  data_arrivo_effettiva=date(2023, 9, 28), data_partenza_effettiva=date(2024, 1, 30))
    la8 = make_la(p8, 1, date(2023, 9, 5), "approvato", data_decisione=date(2023, 9, 12), revisionato_da=coord2.id)
    add_exam(la8, "H02C5A", "Artificial Intelligence",       6, "CT0601", "Intelligenza Artificiale", 6,
             voto=28, data_sup=date(2024, 1, 15), esito="approvato", nota=NOTE_OK, data_dec=date(2024, 2, 10), valutato_da=coord2.id)
    add_exam(la8, "H07Z9A", "Natural Language Processing",   4, "CT0605", "Elaborazione del Linguaggio Naturale", 6,
             voto=22, data_sup=date(2024, 1, 20), esito="rifiutato",
             nota="I crediti (4 ECTS) non sono sufficienti a coprire i 6 CFU del corso Cà Foscari: riconoscimento respinto.",
             data_dec=date(2024, 2, 10), valutato_da=coord2.id)
    add_exam(la8, "H05K1A", "Computer Vision",               6, "CT0603", "Visione Artificiale", 6,
             voto=30, data_sup=date(2024, 1, 26))  # voto inserito, riconoscimento ancora pendente
    add_transcript(p8, date(2024, 2, 1))

    # ── (9) exam_recognition_completed — Giulia @ Lisbon, ref. Paolo.
    #        Tutti gli esami con voto e riconosciuti: l'ufficio Overseas puo' chiuderla.
    p9 = make_app(s2, coord2, lisbon, "2023/2024", "anno_intero", "in_riconoscimento_esami",
                  pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2023, 9, 15),
                  data_arrivo_effettiva=date(2023, 9, 20), data_partenza_effettiva=date(2024, 6, 30))
    la9 = make_la(p9, 1, date(2023, 9, 1), "approvato", data_decisione=date(2023, 9, 8), revisionato_da=coord2.id)
    add_exam(la9, "CC4001", "Web Technologies", 6, "CT0440", "Tecnologie Web",  6, voto=30, data_sup=date(2024, 5, 10), esito="approvato", nota=NOTE_OK, data_dec=date(2024, 9, 1), valutato_da=coord2.id)
    add_exam(la9, "CC4010", "Cloud Computing",  6, "CT0372", "Cloud Computing", 6, voto=31, data_sup=date(2024, 6, 2),  esito="approvato", nota=NOTE_OK, data_dec=date(2024, 9, 1), valutato_da=coord2.id)
    add_transcript(p9, date(2024, 7, 1))

    # ── (10) closed con una MODIFICA APPROVATA nello storico — Xiao Li @ XJTLU, ref. Elena.
    #         Ciclo completo incl. una modifica del LA approvata (la nuova mappatura e' rimasta).
    p10 = make_app(s5, coord1, xjtlu, "2023/2024", "anno_intero", "chiusa",
                   pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2023, 8, 30),
                   data_arrivo_effettiva=date(2023, 9, 1), data_partenza_effettiva=date(2024, 6, 30),
                   chiusa_da=staff.id, chiusa_at=date(2024, 9, 15))
    la10v1 = make_la(p10, 1, date(2023, 8, 20), "approvato", data_decisione=date(2023, 8, 28), revisionato_da=coord1.id)
    add_exam(la10v1, "CSE301", "Introduction to Artificial Intelligence", 5, "CT0601", "Intelligenza Artificiale", 6,
             esito="approvato", nota=NOTE_PRE, data_dec=date(2023, 8, 28), valutato_da=coord1.id)
    la10v2 = make_la(p10, 2, date(2023, 11, 2), "approvato", data_decisione=date(2023, 11, 8),
                     proposto_da=s5.id, revisionato_da=coord1.id,
                     descrizione='Sostituzione di "Introduction to Artificial Intelligence" con "Deep Learning" '
                                 'e aggiunta di "Big Data Analytics".')
    add_exam(la10v2, "CSE305", "Deep Learning",       5, "CT0601", "Intelligenza Artificiale", 6, voto=30, data_sup=date(2024, 5, 20), esito="approvato", nota="Eccellente risultato — riconoscimento completo approvato.", data_dec=date(2024, 9, 10), valutato_da=coord1.id)
    add_exam(la10v2, "CSE410", "Big Data Analytics",  5, "CT0658", "Sistemi Distribuiti",      6, voto=29, data_sup=date(2024, 5, 28), esito="approvato", nota=NOTE_OK, data_dec=date(2024, 9, 10), valutato_da=coord1.id)
    add_transcript(p10, date(2024, 7, 5))

    # ── (11) closed (semplice) — Francesca @ Barcelona, ref. Anna.
    p11 = make_app(s6, coord3, barcelona, "2022/2023", "secondo_semestre", "chiusa",
                   pre_partenza_completata_da=staff2.id, pre_partenza_completata_at=date(2023, 1, 30),
                   data_arrivo_effettiva=date(2023, 2, 8), data_partenza_effettiva=date(2023, 6, 30),
                   chiusa_da=staff2.id, chiusa_at=date(2023, 9, 25))
    la11 = make_la(p11, 1, date(2023, 1, 20), "approvato", data_decisione=date(2023, 1, 27), revisionato_da=coord3.id)
    add_exam(la11, "362442", "International Economics", 6, "ET2002", "Economia Internazionale", 6, voto=27, data_sup=date(2023, 6, 12), esito="approvato", nota=NOTE_OK, data_dec=date(2023, 9, 20), valutato_da=coord3.id)
    add_exam(la11, "362451", "Financial Markets",       6, "ET2010", "Mercati Finanziari",      6, voto=29, data_sup=date(2023, 6, 20), esito="approvato", nota=NOTE_OK, data_dec=date(2023, 9, 20), valutato_da=coord3.id)
    add_transcript(p11, date(2023, 7, 10))

    # ── (12) canceled dallo studente (prima della partenza) — Sara @ Uppsala, ref. Elena.
    p12 = make_app(s4, coord1, uppsala, "2025/2026", "primo_semestre", "annullata",
                   cancellazione_da=s4.id, cancellazione_at=date(2025, 9, 25),
                   cancellazione_motivazione="Rinuncia per motivi personali prima della partenza.")
    la12 = make_la(p12, 1, date(2025, 9, 15), "in_attesa")
    add_exam(la12, "1DT096", "Operating Systems", 5, "CT0361", "Sistemi Operativi", 6)

    # ── (13) canceled dall'ufficio Overseas — Davide @ Amsterdam, ref. Anna.
    p13 = make_app(s7, coord3, amsterdam, "2025/2026", "primo_semestre", "annullata",
                   cancellazione_da=staff.id, cancellazione_at=date(2025, 9, 22),
                   cancellazione_motivazione="Pratica annullata dall'ufficio Overseas: documentazione incompleta entro i termini previsti.")
    la13 = make_la(p13, 1, date(2025, 9, 10), "in_attesa")
    add_exam(la13, "5062ALG6Y",  "Algorithms",      6, "CT0204", "Algoritmi e Strutture Dati", 6)
    add_exam(la13, "5072DASP6Y", "Data Structures", 6, "CT0658", "Sistemi Distribuiti",        6)

    # ── (14) waiting_for_la_approval — Francesca @ Trinity College Dublin, ref. Anna.
    p14 = make_app(s6, coord3, dublin, "2025/2026", "anno_intero", "in_attesa_approvazione_la")
    la14 = make_la(p14, 1, date(2025, 10, 18), "in_attesa")
    add_exam(la14, "ECU33011", "Econometrics",      5, "ET2030", "Econometria",       6)
    add_exam(la14, "BUU33580", "Corporate Finance", 5, "ET2015", "Finanza Aziendale", 6)

    # ════════════════════════════════════════════════════════════════════════
    # PRATICHE DEMO per il VIDEO — costruite sui 3 account d'esempio della pagina
    # di login (studente Mario Rossi, docente referente Elena Martinelli, ufficio
    # Overseas Roberto Ferrari) così che da quei soli account si possa mostrare
    # OGNI funzionalità del programma. L'ufficio Overseas vede tutte le pratiche,
    # quindi pre-partenza/chiusura/annullamento sono già coperti dal dataset sopra.
    # ════════════════════════════════════════════════════════════════════════

    # ── (15) mobility_in_progress "pulita" (nessuna modifica pendente) — Mario @ Sorbonne, ref. Elena.
    #        Serve a Mario per mostrare LIVE: inserimento data di partenza effettiva
    #        e la PROPOSTA di una modifica al Learning Agreement durante la mobilità.
    p15 = make_app(s1, coord1, sorbonne, "2024/2025", "secondo_semestre", "mobilita_in_corso",
                   pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2025, 2, 1),
                   data_arrivo_effettiva=date(2025, 2, 18))
    la15 = make_la(p15, 1, date(2025, 1, 12), "approvato", data_decisione=date(2025, 1, 20), revisionato_da=coord1.id)
    add_exam(la15, "LU2IN001", "Machine Learning", 6, "CT0602", "Apprendimento Automatico", 6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 1, 20), valutato_da=coord1.id)
    add_exam(la15, "LU2IN010", "Computer Vision",  6, "CT0603", "Visione Artificiale",       6, esito="approvato", nota=NOTE_PRE, data_dec=date(2025, 1, 20), valutato_da=coord1.id)

    # ── (16) mobility_in_progress con date complete — Mario @ Uppsala, ref. Elena.
    #        Serve a Mario per mostrare LIVE: caricamento del Transcript of Records e
    #        inserimento di voto/data per ciascun esame (passa a in_riconoscimento_esami).
    p16 = make_app(s1, coord1, uppsala, "2024/2025", "primo_semestre", "mobilita_in_corso",
                   pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2024, 8, 20),
                   data_arrivo_effettiva=date(2024, 8, 28), data_partenza_effettiva=date(2025, 1, 20))
    la16 = make_la(p16, 1, date(2024, 8, 5), "approvato", data_decisione=date(2024, 8, 12), revisionato_da=coord1.id)
    add_exam(la16, "1DT060", "Algorithms and Data Structures", 8, "CT0204", "Algoritmi e Strutture Dati", 6, esito="approvato", nota=NOTE_PRE, data_dec=date(2024, 8, 12), valutato_da=coord1.id)
    add_exam(la16, "1DT072", "Computer Networks",              5, "CT0301", "Reti di Calcolatori",         6, esito="approvato", nota=NOTE_PRE, data_dec=date(2024, 8, 12), valutato_da=coord1.id)

    # ── (17) under_exam_recognition — Mario @ KU Leuven, ref. Elena.
    #        ToR caricato e voti inseriti, entrambi gli esami con riconoscimento ancora
    #        PENDENTE: serve a Elena per mostrare LIVE il riconoscimento esami
    #        (può approvarne uno e rifiutarne un altro con motivazione).
    p17 = make_app(s1, coord1, leuven, "2023/2024", "primo_semestre", "in_riconoscimento_esami",
                   pre_partenza_completata_da=staff.id, pre_partenza_completata_at=date(2023, 9, 18),
                   data_arrivo_effettiva=date(2023, 9, 25), data_partenza_effettiva=date(2024, 1, 28))
    la17 = make_la(p17, 1, date(2023, 9, 3), "approvato", data_decisione=date(2023, 9, 10), revisionato_da=coord1.id)
    add_exam(la17, "H02A4A", "Advanced Databases", 6, "CT0371", "Basi di Dati",             6, voto=29, data_sup=date(2024, 1, 15))
    add_exam(la17, "H05N0A", "Machine Learning",   6, "CT0602", "Apprendimento Automatico", 6, voto=27, data_sup=date(2024, 1, 20))
    add_transcript(p17, date(2024, 2, 1))

    db.session.commit()

    print("Created 17 mobility applications covering every lifecycle stage")
    _print_credentials()

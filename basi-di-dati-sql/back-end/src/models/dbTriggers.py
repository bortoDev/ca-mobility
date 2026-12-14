"""
Trigger di integrità a livello di base di dati.

INVARIANTI GARANTITI
--------------------
1) trg_check_ruoli_pratica  — su pratica_mobilita (INSERT e UPDATE):
   id_utente deve avere ruolo 'studente' e id_docente 'docente_referente'.
   (un CHECK non può leggere un'altra tabella, quindi serve un trigger.)
2) trg_check_pre_partenza   — su pratica_mobilita (UPDATE di stato):
   il passaggio a 'pre_partenza_completata' è ammesso solo da
   'in_attesa_approvazione_la' e con almeno un LA in stato 'approvato'.
3) trg_check_chiusura       — su pratica_mobilita (UPDATE di stato):
   il passaggio a 'chiusa' è ammesso solo da 'in_riconoscimento_esami',
   con il Transcript caricato e senza esami 'in_attesa' nel LA in vigore
   (ultimo LA approvato).

La sintassi è tenuta dialetto-consapevole:
    - SQLite     : trigger con RAISE(ABORT, ...) (equivalenti; SQLite non ha
                   le funzioni PL/pgSQL e non ammette INSERT OR UPDATE nello
                   stesso CREATE TRIGGER, quindi il check ruoli è sdoppiato in
                   due trigger _ins / _upd).
"""

from sqlalchemy import text


# Ruoli: BEFORE INSERT OR UPDATE va sdoppiato (SQLite non li unisce).
# Uso IS NOT (operatore null-safe) così un id inesistente verrebbe respinto;
# in pratica le FK garantiscono già la presenza dell'utente referenziato.
_SQLITE_RUOLI_INS = """
CREATE TRIGGER trg_check_ruoli_pratica_ins
BEFORE INSERT ON pratica_mobilita
FOR EACH ROW
WHEN (SELECT ruolo FROM utente WHERE id = NEW.id_utente)  IS NOT 'studente'
  OR (SELECT ruolo FROM utente WHERE id = NEW.id_docente) IS NOT 'docente_referente'
BEGIN
    SELECT RAISE(ABORT, 'Ruoli pratica non validi: attesi studente / docente_referente');
END;
"""

_SQLITE_RUOLI_UPD = """
CREATE TRIGGER trg_check_ruoli_pratica_upd
BEFORE UPDATE ON pratica_mobilita
FOR EACH ROW
WHEN (SELECT ruolo FROM utente WHERE id = NEW.id_utente)  IS NOT 'studente'
  OR (SELECT ruolo FROM utente WHERE id = NEW.id_docente) IS NOT 'docente_referente'
BEGIN
    SELECT RAISE(ABORT, 'Ruoli pratica non validi: attesi studente / docente_referente');
END;
"""

_SQLITE_PRE_PARTENZA = """
CREATE TRIGGER trg_check_pre_partenza
BEFORE UPDATE OF stato ON pratica_mobilita
FOR EACH ROW
WHEN NEW.stato = 'pre_partenza_completata' AND NEW.stato <> OLD.stato
BEGIN
    SELECT CASE
        WHEN OLD.stato <> 'in_attesa_approvazione_la'
            THEN RAISE(ABORT, 'Pre-partenza non consentita: stato di partenza non valido')
        WHEN NOT EXISTS (
            SELECT 1 FROM learning_agreement
            WHERE id_pratica = NEW.id AND stato = 'approvato'
        )
            THEN RAISE(ABORT, 'Pre-partenza non consentita: nessun Learning Agreement approvato')
    END;
END;
"""

_SQLITE_CHIUSURA = """
CREATE TRIGGER trg_check_chiusura
BEFORE UPDATE OF stato ON pratica_mobilita
FOR EACH ROW
WHEN NEW.stato = 'chiusa' AND NEW.stato <> OLD.stato
BEGIN
    SELECT CASE
        WHEN OLD.stato <> 'in_riconoscimento_esami'
            THEN RAISE(ABORT, 'Chiusura non consentita: stato di partenza non valido')
        WHEN NOT EXISTS (
            SELECT 1 FROM transcript_of_records WHERE id_pratica = NEW.id
        )
            THEN RAISE(ABORT, 'Chiusura non consentita: Transcript of Records mancante')
        WHEN (
            SELECT COUNT(*) FROM mapping_esami
            WHERE id_la = (
                SELECT id FROM learning_agreement
                WHERE id_pratica = NEW.id AND stato = 'approvato'
                ORDER BY versione DESC LIMIT 1)
              AND esito_riconoscimento = 'in_attesa'
        ) > 0
            THEN RAISE(ABORT, 'Chiusura non consentita: esami non ancora riconosciuti')
    END;
END;
"""

# Al massimo UN LA 'in_attesa' per pratica (vedi nota sul ramo PostgreSQL).
# INSERT: nasce una nuova versione 'in_attesa' (flusso "proponi modifica").
_SQLITE_UNICO_LA_INS = """
CREATE TRIGGER trg_check_unico_la_pending_ins
BEFORE INSERT ON learning_agreement
FOR EACH ROW
WHEN NEW.stato = 'in_attesa'
 AND EXISTS (
     SELECT 1 FROM learning_agreement
     WHERE id_pratica = NEW.id_pratica AND stato = 'in_attesa'
 )
BEGIN
    SELECT RAISE(ABORT, 'Esiste gia'' un Learning Agreement in attesa per questa pratica');
END;
"""

# UPDATE: una bozza viene promossa a 'in_attesa' (flusso "upload PDF").
# Il guardiano OLD.stato <> 'in_attesa' evita falsi positivi sul re-upload di
# una versione già in attesa (che resta 'in_attesa'); id <> NEW.id esclude se stessa.
_SQLITE_UNICO_LA_UPD = """
CREATE TRIGGER trg_check_unico_la_pending_upd
BEFORE UPDATE OF stato ON learning_agreement
FOR EACH ROW
WHEN NEW.stato = 'in_attesa' AND OLD.stato <> 'in_attesa'
 AND EXISTS (
     SELECT 1 FROM learning_agreement
     WHERE id_pratica = NEW.id_pratica AND stato = 'in_attesa' AND id <> NEW.id
 )
BEGIN
    SELECT RAISE(ABORT, 'Esiste gia'' un Learning Agreement in attesa per questa pratica');
END;
"""


# Nomi dei trigger, per i DROP idempotenti.
_TRIGGER_NAMES = (
    "trg_check_ruoli_pratica",          # PostgreSQL
    "trg_check_ruoli_pratica_ins",      # SQLite
    "trg_check_ruoli_pratica_upd",      # SQLite
    "trg_check_pre_partenza",
    "trg_check_chiusura",
    "trg_check_unico_la_pending",       # PostgreSQL
    "trg_check_unico_la_pending_ins",   # SQLite
    "trg_check_unico_la_pending_upd",   # SQLite
)

# Crea i trigger di integrità
def create_triggers(db) -> None:
    with db.engine.begin() as conn:
            for name in _TRIGGER_NAMES:
                conn.execute(text(f"DROP TRIGGER IF EXISTS {name}"))

            conn.execute(text(_SQLITE_RUOLI_INS))
            conn.execute(text(_SQLITE_RUOLI_UPD))
            conn.execute(text(_SQLITE_PRE_PARTENZA))
            conn.execute(text(_SQLITE_CHIUSURA))
            conn.execute(text(_SQLITE_UNICO_LA_INS))
            conn.execute(text(_SQLITE_UNICO_LA_UPD))

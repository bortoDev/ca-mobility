-- File generato automaticamente dai modelli ORM di SQLAlchemy e dai trigger di integrità del progetto.

CREATE TABLE istituto_partner (
	id INTEGER NOT NULL, 
	nome VARCHAR(255) NOT NULL, 
	paese VARCHAR(100) NOT NULL, 
	citta VARCHAR(100) NOT NULL, 
	sito_web VARCHAR(255), 
	PRIMARY KEY (id)
);

CREATE TABLE utente (
	id INTEGER NOT NULL, 
	nome VARCHAR(100) NOT NULL, 
	cognome VARCHAR(100) NOT NULL, 
	email VARCHAR(255) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	salt VARCHAR(255) NOT NULL, 
	ruolo VARCHAR(17) NOT NULL, 
	matricola VARCHAR(20), 
	dipartimento VARCHAR(100), 
	PRIMARY KEY (id), 
	CONSTRAINT check_email_format CHECK (email LIKE '%@%'), 
	CONSTRAINT check_matricola CHECK ((ruolo = 'studente' AND matricola IS NOT NULL) OR (ruolo != 'studente' AND matricola IS NULL)), 
	CONSTRAINT check_docente CHECK ((ruolo = 'docente_referente' AND dipartimento IS NOT NULL) OR (ruolo != 'docente_referente' AND dipartimento IS NULL)), 
	UNIQUE (email), 
	CONSTRAINT ruolo_utente CHECK (ruolo IN ('studente', 'docente_referente', 'ufficio_overseas'))
);

CREATE TABLE pratica_mobilita (
	id INTEGER NOT NULL, 
	id_utente INTEGER NOT NULL, 
	id_docente INTEGER NOT NULL, 
	id_istituto INTEGER NOT NULL, 
	anno_accademico VARCHAR(9) NOT NULL, 
	periodo_previsto VARCHAR(16) NOT NULL, 
	stato VARCHAR(25) NOT NULL, 
	data_arrivo_effettiva DATE, 
	data_partenza_effettiva DATE, 
	pre_partenza_completata_da INTEGER, 
	pre_partenza_completata_at DATE, 
	chiusa_da INTEGER, 
	chiusa_at DATE, 
	cancellazione_da INTEGER, 
	cancellazione_at DATE, 
	cancellazione_motivazione VARCHAR(1000), 
	PRIMARY KEY (id), 
	CONSTRAINT check_studente_diverso_docente CHECK (id_utente != id_docente), 
	CONSTRAINT check_formato_anno CHECK (LENGTH(anno_accademico) = 9 AND SUBSTR(anno_accademico,5,1) = '/'), 
	CONSTRAINT check_date_mobilita CHECK (data_arrivo_effettiva IS NULL OR data_partenza_effettiva IS NULL OR data_arrivo_effettiva <= data_partenza_effettiva), 
	CONSTRAINT check_coerenza_fasi_date CHECK ((stato IN ('creata','in_attesa_approvazione_la','pre_partenza_completata','annullata')  AND data_arrivo_effettiva IS NULL) OR (stato IN ('mobilita_in_corso','in_riconoscimento_esami')  AND data_arrivo_effettiva IS NOT NULL) OR (stato = 'chiusa'  AND data_arrivo_effettiva IS NOT NULL  AND data_partenza_effettiva IS NOT NULL)), 
	FOREIGN KEY(id_utente) REFERENCES utente (id) ON UPDATE CASCADE, 
	FOREIGN KEY(id_docente) REFERENCES utente (id) ON UPDATE CASCADE, 
	FOREIGN KEY(id_istituto) REFERENCES istituto_partner (id) ON UPDATE CASCADE, 
	CONSTRAINT periodo_mobilita CHECK (periodo_previsto IN ('primo_semestre', 'secondo_semestre', 'anno_intero')), 
	CONSTRAINT stato_pratica CHECK (stato IN ('creata', 'in_attesa_approvazione_la', 'pre_partenza_completata', 'mobilita_in_corso', 'in_riconoscimento_esami', 'chiusa', 'annullata')), 
	FOREIGN KEY(pre_partenza_completata_da) REFERENCES utente (id) ON DELETE SET NULL ON UPDATE CASCADE, 
	FOREIGN KEY(chiusa_da) REFERENCES utente (id) ON DELETE SET NULL ON UPDATE CASCADE, 
	FOREIGN KEY(cancellazione_da) REFERENCES utente (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE learning_agreement (
	id INTEGER NOT NULL, 
	id_pratica INTEGER NOT NULL, 
	versione INTEGER NOT NULL, 
	file_path VARCHAR(500), 
	file_name VARCHAR(255), 
	data_caricamento DATE, 
	descrizione_modifica VARCHAR(1000), 
	stato VARCHAR(9) NOT NULL, 
	data_decisione DATE, 
	motivazione_rifiuto VARCHAR(1000), 
	proposto_da INTEGER, 
	revisionato_da INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_la_pratica_versione UNIQUE (id_pratica, versione), 
	CONSTRAINT check_versione_positiva CHECK (versione > 0), 
	CONSTRAINT check_motivazione_rifiuto CHECK ((stato = 'rifiutato' AND motivazione_rifiuto IS NOT NULL) OR (stato != 'rifiutato' AND motivazione_rifiuto IS NULL)), 
	CONSTRAINT check_data_decisione CHECK ((stato IN ('in_attesa','bozza') AND data_decisione IS NULL) OR (stato NOT IN ('in_attesa','bozza') AND data_decisione IS NOT NULL)), 
	CONSTRAINT check_file_se_non_bozza CHECK (stato = 'bozza' OR file_path IS NOT NULL), 
	FOREIGN KEY(id_pratica) REFERENCES pratica_mobilita (id) ON DELETE CASCADE ON UPDATE CASCADE, 
	CONSTRAINT stato_la CHECK (stato IN ('bozza', 'in_attesa', 'approvato', 'rifiutato')), 
	FOREIGN KEY(proposto_da) REFERENCES utente (id) ON DELETE SET NULL ON UPDATE CASCADE, 
	FOREIGN KEY(revisionato_da) REFERENCES utente (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE transcript_of_records (
	id INTEGER NOT NULL, 
	id_pratica INTEGER NOT NULL, 
	file_path VARCHAR(500) NOT NULL, 
	file_name VARCHAR(255), 
	data_caricamento DATE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (id_pratica), 
	FOREIGN KEY(id_pratica) REFERENCES pratica_mobilita (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE mapping_esami (
	id INTEGER NOT NULL, 
	id_la INTEGER NOT NULL, 
	codice_estero VARCHAR(50) NOT NULL, 
	titolo_estero VARCHAR(255) NOT NULL, 
	crediti_estero INTEGER NOT NULL, 
	codice_cafoscari VARCHAR(50) NOT NULL, 
	titolo_cafoscari VARCHAR(255) NOT NULL, 
	crediti_cafoscari INTEGER NOT NULL, 
	voto_ottenuto INTEGER, 
	data_superamento DATE, 
	esito_riconoscimento VARCHAR(9) NOT NULL, 
	nota_riconoscimento VARCHAR(500), 
	data_decisione_riconoscimento DATE, 
	valutato_da INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT check_crediti_estero_pos CHECK (crediti_estero > 0), 
	CONSTRAINT check_crediti_cafoscari_pos CHECK (crediti_cafoscari > 0), 
	CONSTRAINT check_coerenza_risultato CHECK ((voto_ottenuto IS NULL AND data_superamento IS NULL) OR (voto_ottenuto IS NOT NULL AND data_superamento IS NOT NULL)), 
	CONSTRAINT check_range_voto CHECK (voto_ottenuto IS NULL OR (voto_ottenuto BETWEEN 18 AND 31)), 
	FOREIGN KEY(id_la) REFERENCES learning_agreement (id) ON DELETE CASCADE ON UPDATE CASCADE, 
	CONSTRAINT esito_valutazione CHECK (esito_riconoscimento IN ('approvato', 'rifiutato', 'in_attesa')), 
	FOREIGN KEY(valutato_da) REFERENCES utente (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TRIGGER trg_check_ruoli_pratica_ins
BEFORE INSERT ON pratica_mobilita
FOR EACH ROW
WHEN (SELECT ruolo FROM utente WHERE id = NEW.id_utente)  IS NOT 'studente'
  OR (SELECT ruolo FROM utente WHERE id = NEW.id_docente) IS NOT 'docente_referente'
BEGIN
    SELECT RAISE(ABORT, 'Ruoli pratica non validi: attesi studente / docente_referente');
END;

CREATE TRIGGER trg_check_ruoli_pratica_upd
BEFORE UPDATE ON pratica_mobilita
FOR EACH ROW
WHEN (SELECT ruolo FROM utente WHERE id = NEW.id_utente)  IS NOT 'studente'
  OR (SELECT ruolo FROM utente WHERE id = NEW.id_docente) IS NOT 'docente_referente'
BEGIN
    SELECT RAISE(ABORT, 'Ruoli pratica non validi: attesi studente / docente_referente');
END;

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

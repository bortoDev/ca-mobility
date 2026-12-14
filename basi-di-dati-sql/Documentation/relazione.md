---
title: "Relazione di progetto"
subtitle: "Basi di Dati Mod. 1/2 — A.A. 2025/2026"
author: "Andrea Matteazzi, Andrei Stetco, Filippo Bortolato"
date: "Università Ca' Foscari Venezia"
lang: it
geometry: margin=2.4cm
fontsize: 11pt
linkcolor: "blue"
toc: true
toc-depth: 2
---

\newpage

# 1. Introduzione

Questo documento descrive il progetto da noi realizzato per il corso di Basi di Dati
e le varie scelte progettuali e implementative che abbiamo attuato. 

La cosa che ci ha guidato fin da subito è stata una scelta un po' particolare:
avevamo già sviluppato un gemello di questa applicazione per il corso di
*Tecnologie e Applicazioni Web* (TAW), dove però il backend era scritto in
TypeScript e si appoggiava a MongoDB, quindi a un database NoSQL. Per il
corso di Basi di Dati abbiamo dovuto rifare lo stesso progetto
ma con un back-end completamente diverso che usa un database relazionale (in questo caso usando il DBMS SQLite) e un web server scritto in Python basato principalmente sulle librerie Flask e SQLAlchemy, come richiesto dalla traccia.
Per ottimizzare il processo di realizzazione dei due progetti, e per migliorare la nostra capacità di scrittura di un buon codice riutilizzabile e modulare, abbiamo deciso di utilizzare lo **stesso frontend Angular**, con l'obiettivo di renderlo funzionante per tutti e due i progetti senza dover apportare alcuna modifica al lato front-end ma essere plug-in con i due back-end realizzati. Per fare ciò abbiamo utilizzato il medesimo contratto API (il file `openapi_ca-mobility.yaml`).
Questa sfida che ci siamo imposti ha influenzato alcune nostre scelte implementative, spiegate in seguito.


Il documento è organizzato così: nel **Capitolo 2** descriviamo le funzionalità
che l'applicazione mette a disposizione e come abbiamo interpretato la traccia;
nel **Capitolo 3** spieghiamo la progettazione concettuale e logica della base
di dati, con i diagrammi; nel **Capitolo 4** raccogliamo alcune delle query più
interessanti; nel **Capitolo 5** entriamo nelle scelte progettuali vere e
proprie (integrità, sicurezza, indici, gestione dei file, stati delle pratiche);
nel **Capitolo 6** mettiamo le informazioni tecniche di contorno (librerie,
Docker, test); infine, in **appendice**, trovate il contributo dei singoli membri del
gruppo.

# 2. Funzionalità principali

L'applicazione gestisce il ciclo di vita completo di una pratica di mobilità, e
distingue tre tipi di utente con permessi diversi.

Lo **studente** crea le proprie pratiche scegliendo l'anno accademico, l'istituto
ospitante (da una lista predefinita), il periodo previsto (primo semestre,
secondo semestre o anno intero) e il docente referente. Dopo la prima fase di creazione
inserisce il *mapping* degli esami, cioè l'elenco degli insegnamenti che intende
sostenere all'estero abbinati a quelli del proprio piano di studi a Ca' Foscari,
con codici, titoli e crediti di entrambi. Poi carica il file PDF del Learning
Agreement firmato. Durante la mobilità può registrare le date effettive di
arrivo e partenza e, se il piano cambia, può **proporre una modifica** al
Learning Agreement (nuovo elenco esami + nuovo PDF). Dopo il rientro carica il
Transcript of Records e completa gli esami con voto e data di superamento.

Il **docente referente** vede solo le pratiche di cui è referente. Può aprire e
scaricare il PDF del Learning Agreement, approvarlo o rifiutarlo (con
motivazione obbligatoria in caso di rifiuto), valutare le eventuali modifiche
proposte durante la mobilità e infine, a Transcript caricato, approvare o
rifiutare ogni singolo esame con il relativo voto.

L'**ufficio Overseas** vede tutte le pratiche. Gestisce la lista degli istituti
partner (li aggiunge e li rimuove), registra il completamento della fase
**pre-partenza** (consentito solo quando il Learning Agreement è stato
approvato) e infine **chiude** la pratica, ma solo quando il Transcript è stato
caricato e tutti gli esami sono stati riconosciuti. Se avvengono delle anomalie può inoltre 
**annullare** una pratica, previa motivazione. 

Oltre ai requisiti minimi della traccia, abbiamo realizzato anche un paio di elementi utili
ad arricchire il progetto: lo **storico dei documenti e delle modifiche**, dei **filtri** per filtrare le varie pratiche, 
delle piccole **statistiche** per migliorare l'esperienza utente e la sua dashboard, ed altri piccoli dettagli minori.

# 3. Progettazione concettuale e logica

## 3.1 Schema concettuale ad oggetti

Lo schema concettuale ruota attorno a un'entità centrale, la **Pratica di
Mobilità**, che fa da collante fra tutto il resto. Le entità principali sono sei:

- **Utente**: rappresenta tutte le persone del sistema. A livello concettuale
  l'abbiamo modellata come una **generalizzazione**: la superclasse `Utente`
  raccoglie gli attributi comuni (nome, cognome, email, credenziali) e si
  specializza in tre sottoclassi — **Studente** (con la matricola),
  **Coordinatore** (il docente referente, con il dipartimento) e **Staff**
  (l'ufficio Overseas, senza attributi aggiuntivi). Nello schema logico questa
  gerarchia viene **accorpata in un'unica tabella** con un attributo `ruolo` che
  fa da discriminatore, così da evitare tre tabelle quasi identiche (scelta che
  approfondiamo fra le scelte progettuali).
- **Istituto Partner**: l'ateneo ospitante, con nome, paese e città.
- **Pratica di Mobilità**: la domanda e il suo stato.
- **Learning Agreement**: il documento, gestito in modo **versionato** (ogni
  modifica è una nuova versione).
- **Mapping Esami**: la singola riga di corrispondenza esame estero ↔ esame
  Ca' Foscari, con voto e riconoscimento.
- **Transcript of Records**: il documento finale degli esami sostenuti.

L'entità Utente partecipa alla Pratica in **due modi diversi**: lo **Studente**
la presenta, e il **Coordinatore** ne è referente. Sono due associazioni
distinte, che nello schema logico (dove la gerarchia è accorpata in `utente`)
diventano due chiavi esterne separate verso la stessa tabella (`id_utente` e
`id_docente`).

Qui sotto viene rappresentato lo **schema concettuale ad oggetti** del nostro progetto:

![Schema concettuale](img/schema_concettuale.png)

## 3.2 Schema logico (relazionale)

Tradotto in schema logico, lo schema è normalizzato in **terza forma normale**: ogni
attributo dipende dalla chiave, e non ci sono dipendenze transitive o dati
ridondanti. Le sei entità diventano sei tabelle, e le associazioni uno-a-molti
diventano chiavi esterne sul lato "molti". 

Qui sotto viene rappresentato lo **schema logico relazionale** del nostro progetto:

![Schema logico relazionale](img/schema_logico.png)

In notazione testuale, con le chiavi primarie come primo attributo di ogni
relazione e le chiavi esterne indicate con una freccia (→):

```
utente(id, nome, cognome, email, password_hash, salt, ruolo,
       matricola, dipartimento)
    UNIQUE(email)

istituto_partner(id, nome, paese, citta, sito_web)

pratica_mobilita(id, id_utente→utente, id_docente→utente,
       id_istituto→istituto_partner, anno_accademico, periodo_previsto,
       stato, data_arrivo_effettiva, data_partenza_effettiva,
       pre_partenza_completata_da→utente, pre_partenza_completata_at,
       chiusa_da→utente, chiusa_at,
       cancellazione_da→utente, cancellazione_at, cancellazione_motivazione)

learning_agreement(id, id_pratica→pratica_mobilita, versione, file_path,
       file_name, data_caricamento, descrizione_modifica, stato,
       data_decisione, motivazione_rifiuto,
       proposto_da→utente, revisionato_da→utente)
    UNIQUE(id_pratica, versione)

mapping_esami(id, id_la→learning_agreement, codice_estero, titolo_estero,
       crediti_estero, codice_cafoscari, titolo_cafoscari, crediti_cafoscari,
       voto_ottenuto, data_superamento, esito_riconoscimento,
       nota_riconoscimento, data_decisione_riconoscimento, valutato_da→utente)

transcript_of_records(id, id_pratica→pratica_mobilita, file_path, file_name,
       data_caricamento)
    UNIQUE(id_pratica)
```

Una nota sull'attributo `salt` della relazione `utente`: in pratica, nel back-end,
questo campo non viene utilizzato, perché la libreria **bcrypt** che usiamo
incorpora il salt direttamente all'interno dell'hash della password (nel campo
`password_hash`), e quindi non ha bisogno di un attributo separato. Abbiamo scelto
comunque di mantenere il campo nello schema per facilitare la manutenzione: se in
futuro si decidesse di cambiare libreria di hashing (passando a una che richiede
un salt gestito separatamente), la colonna è già pronta e non serve modificare lo
schema.

Le due decisioni di modellazione meno banali sono queste. La prima è il
**versionamento del Learning Agreement**: invece di tenere un solo documento per
pratica e sovrascriverlo a ogni modifica, ogni LA è una riga a sé con un numero
di `versione` crescente, vincolato a essere unico per pratica
(`UNIQUE(id_pratica, versione)`). La seconda, conseguente, è che il **mapping
degli esami è agganciato alla versione del LA** (`id_la`), non direttamente alla
pratica. Questo ci ha risolto in modo molto efficente il requisito 7 della traccia ("in
caso di rifiuto di una modifica deve essere ripristinata l'associazione degli
esami precedentemente concordata"): se la versione nuova viene rifiutata, gli
esami "buoni" sono ancora lì attaccati alla versione precedente approvata, non
li abbiamo persi né dobbiamo ricostruirli a mano. Basta tornare a guardare
l'ultimo LA approvato, rendendo tutto il processo più veloce e semplice.

# 4. Query principali

Tutte le query dell'applicazione passano per l'ORM di SQLAlchemy, quindi nel
codice non si vede quasi mai SQL "puro". Qui sotto però mostriamo le più
interessanti anche nella forma SQL equivalente, perché è quella che rende l'idea
di cosa succede davvero sul database. Per ognuna indichiamo anche l'indice che
la sostiene (gli indici sono raccolti nel Capitolo 6).

## 4.1 Elenco delle pratiche filtrato per ruolo

È la query più frequente in assoluto: è quella che popola la dashboard di ogni
utente appena fa login. Il risultato dipende dal ruolo di chi la esegue: lo
studente vede solo le proprie pratiche, il docente solo quelle di cui è
referente, l'ufficio Overseas le vede tutte (nessun filtro). Per la
visualizzazione la pratica viene poi unita all'istituto e allo studente, così da
mostrare subito i dati leggibili e non i soli `id`.

```sql
-- variante "docente referente"
SELECT p.*,
       i.nome AS istituto,
       u.nome || ' ' || u.cognome AS studente
FROM   pratica_mobilita AS p
JOIN   istituto_partner AS i ON i.id = p.id_istituto
JOIN   utente           AS u ON u.id = p.id_utente
WHERE  p.id_docente = :uid;        -- per lo studente: WHERE p.id_utente = :uid
                                   -- per l'ufficio Overseas: nessun WHERE
```

I filtri sul lato "molti" delle due associazioni con l'utente sono serviti dagli
indici `ix_pratica_docente` e `ix_pratica_studente`, che evitano la scansione
completa della tabella delle pratiche.

## 4.2 Lista degli istituti partner per paese

L'ufficio Overseas e lo studente filtrano spesso gli istituti per paese (è uno
dei filtri di dashboard suggeriti dalla traccia, oltre che la tendina di scelta
in fase di creazione della pratica). La query è semplice ma frequente:

```sql
SELECT * FROM istituto_partner
WHERE  paese = :paese
ORDER  BY nome;
```

È sostenuta dall'indice `ix_istituto_paese` sulla colonna `paese`.

In modo analogo, quando lo studente deve scegliere il docente referente, la lista
viene filtrata per ruolo, query servita dall'indice `ix_utente_ruolo`:

```sql
SELECT * FROM utente WHERE ruolo = 'docente_referente';
```

## 4.3 Il Learning Agreement "in vigore"

Dato il versionamento del LA (vedi §3.2), ci serve continuamente sapere qual è
l'**ultimo LA approvato** di una pratica: è l'accordo realmente in vigore, quello
a cui sono agganciati gli esami "buoni". È la query che, di fatto, risolve il
requisito 7 della traccia (al rifiuto di una modifica si torna automaticamente
all'accordo precedente, senza ricostruire nulla).

```sql
SELECT * FROM learning_agreement
WHERE  id_pratica = :id_pratica
  AND  stato = 'approvato'
ORDER  BY versione DESC
LIMIT  1;
```

Il predicato su `id_pratica` + `stato` e l'ordinamento per `versione` sono coperti
esattamente dall'indice composito `ix_la_pratica_stato_versione`.

## 4.4 Esami non ancora riconosciuti di una pratica

Prima di permettere all'ufficio Overseas di chiudere una pratica bisogna
verificare che non restino esami con riconoscimento ancora `in_attesa` sul LA in
vigore. È lo stesso controllo che il trigger `trg_check_chiusura` (vedi §5.3)
applica come ultima barriera lato database:

```sql
SELECT COUNT(*) FROM mapping_esami
WHERE  id_la = (
           SELECT id FROM learning_agreement
           WHERE  id_pratica = :id_pratica AND stato = 'approvato'
           ORDER  BY versione DESC LIMIT 1)
  AND  esito_riconoscimento = 'in_attesa';
```

La sottoquery riusa l'indice di §4.3, mentre il conteggio finale è servito da
`ix_esame_la` (FK verso il LA) e da `ix_esame_esito` (filtro sull'esito).

## 4.5 Pratiche incomplete / per anno accademico

Sempre per la dashboard dell'ufficio Overseas, è utile elencare le pratiche in
un certo stato e/o di un certo anno accademico (per esempio quelle ancora in
attesa di approvazione del LA, cioè "incomplete"). Sono proprio gli esempi di
query frequenti citati dalla traccia.

```sql
SELECT * FROM pratica_mobilita
WHERE  stato = 'in_attesa_approvazione_la'
  AND  anno_accademico = :anno;
```

I due predicati sono coperti dagli indici `ix_pratica_stato` e `ix_pratica_anno`.

# 5. Principali scelte progettuali

## 5.1 La scelta del DBMS: SQLite invece di PostgreSQL

La traccia lasciava libera la scelta del DBMS, consigliando PostgreSQL. Noi
abbiamo scelto **SQLite** per un motivo ragionevole.
Essendo un progetto leggero di piccole dimensioni e non gestendo una quantità enorme di dati, un server PostgreSQL separato sarebbe stato sovradimensionato. SQLite è un database **embedded**: è un singolo file, rendendo il progetto più leggero, senza dover gestire un server/container ulteriore.

Inoltre utilizzando SQLAlchemy come ORM, lo strato applicativo è scritto in modo indipendente dal dialetto SQL, non costringendoci a imparare quello di SQLite, e permettendo in futuro il passaggio a PostgreSQL in un tempo quasi nullo 
e cambiando pochissime righe di codice.

## 5.2 Perché non abbiamo usato le viste

Abbiamo deciso di **non** usarle, per tre motivi concreti.

Primo: le **viste materializzate**, che sarebbero quelle utili per le
performance, in SQLite **non esistono proprio** (e nemmeno SQLAlchemy le sa
gestire in modo dichiarativo). Quindi non avrebbero potuto migliorare le
prestazioni: una vista normale in SQLite è solo una query salvata, viene
ricalcolata ogni volta, non è "precalcolata" come una tabella.

Secondo: anche le viste *normali* non sono dichiarabili attraverso i modelli
SQLAlchemy. Per crearne una avremmo dovuto scrivere del DDL a mano complicando
di gran lunga il possibile passaggio futuro a un altro DBMS come PostgreSQL.

Terzo, ed è il motivo che alla fine ha pesato di più: non ci servivano. Con
l'ORM, navigare i dati è già comodissimo. Le relazioni
(`pratica.learning_agreements`, `la.esami`, `pratica.istituto`...) e qualche
**proprietà calcolata** sul modello fanno il lavoro che altrove faresti con una
vista, ma restando dentro il codice Python e senza duplicare logica nel
database. Per esempio, lo stato "pubblico" di una pratica (quello che vede il
frontend) non è memorizzato: è **derivato** al volo dai dati con una funzione,
così non può mai andare fuori sincrono con la realtà. Per le performance ci siamo
affidati invece agli **indici**, che è lo strumento giusto per il tipo di query
che facciamo.

## 5.3 Integrità dei dati

L'integrità dei dati l'abbiamo gestita mediante l'uso di:

**Chiavi esterne.** Ogni riferimento fra tabelle è una `FOREIGN KEY` con le sue
politiche `ON DELETE`/`ON UPDATE`. I documenti seguono la pratica
(`ON DELETE CASCADE`: se sparisce la pratica spariscono i suoi LA, esami e
transcript), mentre le colonne di audit usano `ON DELETE SET NULL`, così se un
giorno si cancellasse un utente dell'ufficio non si perde lo storico della
pratica, si perde solo il riferimento a "chi" l'aveva chiusa. Le chiavi esterne
in SQLite vanno abilitate esplicitamente, e lo facciamo a ogni connessione con
`PRAGMA foreign_keys = ON`.

**Vincoli CHECK.** Tutti i domini "enumerati" (ruolo, stato, periodo, esito del
riconoscimento) e tutte le regole di coerenza che riguardano una sola riga sono
`CHECK`. Qualche esempio reale: il voto deve stare fra 18 e 31 (con 31 usato per
convenzione come "30 e lode"); voto e data di superamento devono esserci o
mancare insieme; la motivazione è obbligatoria se e solo se il LA è rifiutato;
lo studente non può essere referente di se stesso; l'anno accademico deve avere
il formato `YYYY/YYYY`. C'è anche un vincolo più sottile che lega lo **stato**
della pratica alle date: per esempio una pratica "chiusa" deve per forza avere
sia la data di arrivo sia quella di partenza.

**Trigger.** Alcuni vincoli però guardano *più tabelle insieme*. Per questi abbiamo scritto dei
**trigger**. I principali sono tre: uno controlla che i ruoli sulla pratica
siano coerenti (chi presenta deve essere uno studente, chi è referente un
docente); uno impedisce di completare la pre-partenza se non esiste un LA
approvato; e uno blocca la chiusura della pratica se manca il Transcript o se
restano esami non ancora riconosciuti. Quest'ultimo, per dare l'idea concreta,
è scritto così:

```sql
CREATE TRIGGER trg_check_chiusura
BEFORE UPDATE OF stato ON pratica_mobilita
FOR EACH ROW
WHEN NEW.stato = 'chiusa' AND NEW.stato <> OLD.stato
BEGIN
    SELECT CASE
        WHEN OLD.stato <> 'in_riconoscimento_esami'
            THEN RAISE(ABORT, 'Chiusura non consentita: stato di partenza non valido')
        WHEN NOT EXISTS (SELECT 1 FROM transcript_of_records WHERE id_pratica = NEW.id)
            THEN RAISE(ABORT, 'Chiusura non consentita: Transcript of Records mancante')
        WHEN (SELECT COUNT(*) FROM mapping_esami
              WHERE id_la = (SELECT id FROM learning_agreement
                             WHERE id_pratica = NEW.id AND stato = 'approvato'
                             ORDER BY versione DESC LIMIT 1)
                AND esito_riconoscimento = 'in_attesa') > 0
            THEN RAISE(ABORT, 'Chiusura non consentita: esami non ancora riconosciuti')
    END;
END;
```

C'è anche un trigger che garantisce che esista **al massimo un LA "in attesa"**
per pratica, così non si possono avere due richieste di approvazione pendenti
contemporaneamente.

Gli stessi vincoli sono comunque garantiti anche dal webserver che si interfaccia con il DB e anche dal front-end, per garantire una gestione ottimale dei vincoli e creare messaggi di errore precisi sul tipo di vincolo violato.
Tuttavia i trigger e i CHECK restano comunque lo strato di sicurezza finale: anche se qualcuno scrivesse sul database aggirando il web-server o il front-end i trigger proteggono i dati.

## 5.4 Sicurezza e autorizzazione

Gli utenti si autenticano con login HTTP Basic su `POST /api/login`, che
restituisce un **token JWT** da usare come Bearer su tutte le altre chiamate. Le
password non sono mai in chiaro: sono salvate con **bcrypt**, che usa un salt per
ciascun utente, quindi anche due persone con la stessa password hanno hash
diversi. Il serializzatore degli utenti, inoltre, non espone mai `password_hash`
né `salt`: chi chiama l'API non li vede proprio.

Abbiamo attuato questa soluzione per allinearci al progetto di TAW che richiedeva questa specifica gestione
dell'autenticazione e della sicurezza dell'applicazione (quindi uso di token JWT e bcrypt per la protezione delle password con l'uso del salt).

Il ruolo dell'utente viaggia dentro il token come *claim*. Sopra le route
abbiamo messo un decoratore `role_required(...)` che fa da guardia: se il ruolo
non è fra quelli ammessi risponde `403` ancora prima di entrare nella funzione.
Oltre al ruolo, dove serve controlliamo anche la **proprietà** della risorsa:
non basta essere studente per vedere una pratica, deve essere *la tua* pratica
(`can_view_application`). È la differenza fra "puoi usare questa funzione" e
"puoi vedere questo specifico dato", e per la protezione dei dati personali degli
studenti conta entrambe.

## 5.5 Gestione degli allegati

I PDF (Learning Agreement e Transcript) non finiscono dentro al database: sul
database salviamo solo il **percorso** del file e i metadati (nome originale,
data di caricamento, versione), mentre il file vero sta su disco, in una cartella
di upload. permettendo al db di rimanere leggero. Accettiamo solo file PDF e limitiamo la dimensione a 10 MB,
e il download passa sempre attraverso un endpoint che prima verifica i permessi,
quindi non si può scaricare il documento di un altro indovinando l'URL.

## 5.6 Gli stati della pratica

Ogni pratica ha uno `stato` che ne segue il ciclo di vita:

```
creata → in_attesa_approvazione_la → pre_partenza_completata
       → mobilita_in_corso → in_riconoscimento_esami → chiusa
```

più lo stato `annullata`, raggiungibile quando una pratica viene cancellata
(dallo studente o dall'ufficio). Le transizioni non sono libere: ogni passaggio
ha le sue precondizioni, garantite sia nel codice sia dai trigger descritti
sopra.

## 5.7 Compatibilità con il front-end

Questa è la scelta più particolare del progetto. Il frontend Angular era
stato scritto principalmente per il backend TypeScript+MongoDB di TAW; essendo il corso in inglese,
l'intero progetto è scritto in **inglese**, comprese le variabili/proprietà/stati ecc.
(`student`, `created`, `first_semester`...) e restituisce JSON con una forma in stile Mongoose (per esempio l'utente che ha
caricato un documento arriva già "espanso" dentro al documento, e gli id si
chiamano `_id`). Per questo progetto invece, essendo di un corso completamente in italiano, abbiamo voluto usare 
esclusivamente nomi in italiano. Inoltre i JSON generati da Flask per le risposte hanno una forma diversa da quelli di Mongoose usato in TAW. 

Per far funzionare lo stesso frontend senza toccarlo, abbiamo messo uno strato
di **traduzione e serializzazione al confine**: nel database resta tutto in
italiano e normalizzato, ma appena un dato esce verso l'API viene tradotto nel
vocabolario inglese del contratto e rimodellato nella forma che il frontend si
aspetta (i serializzatori in `utils/serializers.py`, le mappe in
`utils/helpers.py`). Funziona anche al contrario: i body delle richieste che
arrivano accettano sia le chiavi inglesi del contratto sia quelle italiane.

Il caso più interessante è lo **stato della pratica**. Il backend TS aveva stati
"pubblici" più fini dei nostri (per esempio distingue quando il LA è approvato ma
gli esami non sono ancora tutti valutati). Noi questi stati di dettaglio non li
**memorizziamo**: li **calcoliamo** al volo a partire dai dati reali (lo stato
grezzo + lo stato del LA e degli esami), nella funzione `status_db2api`. Così da
un lato il frontend riceve esattamente il vocabolario che si aspetta, e
dall'altro non rischiamo mai di avere uno stato salvato che dice una cosa mentre
i dati ne dicono un'altra. È anche, di nuovo, il motivo per cui non ci servivano
viste: questo tipo di "vista logica" sui dati la facciamo meglio in Python.

In questo modo abbiamo mantenuto il contratto API uguale per entrambi i progetti, potendo mantenere plug-and-play in front-end.

# 6. Ulteriori informazioni

**Stack tecnologico.** Backend in **Python 3** con **Flask** e
**SQLAlchemy** (via Flask-SQLAlchemy), database **SQLite**. Per
l'autenticazione usiamo Flask-JWT-Extended, per le password bcrypt, e Flask-CORS
perché il frontend gira su un'altra porta. Il frontend è quello in **Angular**
riusato dal progetto TAW. È tutto incartato in **Docker**: un
`docker compose up --build` tira su frontend e backend già pronti, e al primo
avvio il backend crea lo schema, i trigger e un set di **dati di test**.

**Dati di test.** Il seed popola 17 pratiche che coprono **tutti** gli stati del
ciclo di vita e i casi particolari chiesti dalla traccia (LA rifiutato e
ricaricato, modifica del LA durante la mobilità, riconoscimento di un esame
rifiutato, cancellazione da parte dello studente e da parte dell'ufficio). I PDF
di Learning Agreement e Transcript sono veri file scaricabili. Le credenziali di
prova sono disponibili nella pagina di login dell'applicazione per facilitare i test (ovviamente in caso di 
messa in produzione del progetto verrebbero tolte).

**Indici.** Abbiamo creato indici sulle chiavi esterne e sulle colonne usate più
spesso nei filtri: lo stato e l'anno accademico della pratica, il ruolo
dell'utente, il paese dell'istituto, lo stato del LA (con l'indice composito
`ix_la_pratica_stato_versione` per ritrovare l'ultimo LA approvato) e l'esito di
riconoscimento degli esami. Sono esattamente le colonne che compaiono nelle query
"da dashboard" del Capitolo 4, dove ogni query è accompagnata dall'indice che la sostiene.

\newpage

# Appendice — Contributo del gruppo

| Componente | Contributo principale |
|---|---|
| *Andrea Matteazzi, matricola: 905842* | Sviluppo dell'intero back-end (route REST, logica applicativa, autenticazione JWT e autorizzazione per ruolo, gestione degli allegati); traduzione dello schema logico nei modelli ORM di SQLAlchemy; stesura della documentazione e realizzazione del video dimostrativo. |
| *Andrei Stetco, matricola: 907738* | Progettazione concettuale e logica dello schema della base di dati; gestione dei vincoli di integrità (trigger, vincoli CHECK, chiavi esterne e indici). |
| *Filippo Bortolato, matricola: 907486* | Sviluppo del front-end; testing e debug del codice; sviluppo dei container (Docker). |

La progettazione dello schema e le scelte architetturali principali sono state
discusse e decise insieme da tutto il gruppo.

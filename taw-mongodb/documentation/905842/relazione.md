## 1. Introduzione

Il progetto è un'applicazione web per la gestione della mobilità Overseas di Ca' Foscari,
cioè i periodi di studio che uno studente svolge presso un ateneo partner extra-europeo.
L'applicazione segue l'intero iter amministrativo, diviso nelle tre macro fasi previste dalla consegna:

1. **Prima della partenza**: lo studente crea una candidatura, indica la mappatura tra gli
   esami che intende sostenere all'estero e quelli del piano di studi di Ca' Foscari, e
   carica il Learning Agreement. Il docente referente lo approva o rifiuta. L'ufficio
   Overseas registra il completamento della fase di pre-partenza.
2. **Durante la mobilità**: lo studente inserisce le date effettive di arrivo e partenza e,
   se cambia il programma d'esame, propone una modifica al Learning Agreement (con un nuovo
   documento), che il referente approva o rifiuta.
3. **Dopo il rientro**: lo studente carica il Transcript of Records, inserisce voti e date
   degli esami sostenuti. Il referente riconosce gli esami e l'ufficio Overseas chiude la
   pratica.

Il sistema quindi gestisce tre tipi di utente - **studenti**, **docenti referenti** e **staff
dell'ufficio Overseas** - con permessi diversi su ciò che possono vedere e modificare.

L'applicazione è composta da un back-end REST in Node.js/Express, un database MongoDB e un
front-end single-page in Angular, ciascuno in un container Docker separato.

---

## 2. Architettura del sistema

### 2.1 Componenti

Il sistema è formato da tre componenti, ognuno nel proprio container:

| Componente | Tecnologia | Porta | Ruolo |
|---|---|---|---|
| `backend` | Node.js 22 + Express 4 + TypeScript | 8080 | API REST, autenticazione JWT, logica di workflow, upload file |
| `mongo-taw` | MongoDB 6 | 27017 | persistenza di utenti, sedi e pratiche |
| `frontend` | Angular 19 (SPA) | 4200 | interfaccia utente, servita da `ng serve` |

\needspace{7cm}

Lo schema delle relazioni è il seguente:

![Architettura del sistema: i tre componenti (frontend Angular, backend Express, database MongoDB) comunicano solo via HTTP/REST e ciascuno gira in un container Docker separato. Il back-end salva i PDF sul proprio filesystem, mantenendone i metadati nel database.](assets/architettura.pdf){width=65%}

Il front-end non accede mai direttamente al database: ogni operazione passa dalle API REST
del back-end, che applica i controlli di autorizzazione e la logica del workflow. I documenti
PDF caricati sono salvati sul filesystem del back-end, mentre nel database restano i loro
metadati (percorso, nome, versione, autore, data), così da alleggerire il carico su MongoDB.

La comunicazione tra front-end e back-end usa solo HTTP/JSON. Il back-end inizializza anche
un server Socket.io (introdotto a lezione), predisposto per eventuali notifiche in tempo reale
in vista di futuri miglioramenti del progetto. Attualmente, però, tutte le funzionalità
sono realizzate interamente appoggiandosi alle API REST.

### 2.2 Struttura del codice sorgente del back-end

```
backend/src/
  ca-mobility.ts          punto di avvio: configura Express, middleware, route, connessione al DB e seed
  SeedDb.ts               popolamento del database con i dati di test
  middleware/index.ts     middleware di autenticazione e autorizzazione (auth, ruoli, ownership)
  models/                 modelli Mongoose
    user.ts
    hostInstitution.ts
    mobilityApplication.ts
  routes/                 route REST divise per risorsa
    index.ts              registrazione di tutte le route
    auth.routes.ts
    users.routes.ts
    institutions.routes.ts
    application.routes.ts
    exams.routes.ts
    learningAgreement.routes.ts
    transcript.routes.ts
  tests/                  test usati per eseguire Debug delle API
  seed_assets/            PDF di esempio usati dal seed
```

La struttura del back-end è organizzata per facilitare la lettura e la manutenzione del codice: ogni **modello Mongoose** sta in un file separato (con il relativo schema, il pattern singleton e le funzioni di accesso). Le **route** sono definite in più file divisi coerentemente per risorsa e montate tutte sotto `/api` tramite un file `index`. I **middleware** sono dichiarati in un unico file dedicato. 

### 2.3 Uso di Docker e Docker Compose

Per semplificare l'avvio dell'intero progetto, composto da tre container separati, abbiamo deciso di utilizzare Docker Compose, tecnologia accennata a lezione, per permettere un avvio rapido, semplice e completo.

L'avvio completo si fa dalla cartella radice con `docker compose up --build`. Docker compose utilizza il file
`docker-compose.yml` che definisce i tre servizi docker, una rete bridge condivisa e due volumi
nominati:

- `mongodb-data` per i dati di MongoDB
- `uploads-data` per i PDF

Il servizio MongoDB ha un `healthcheck`: il back-end parte solo quando il database è pronto
(`depends_on: condition: service_healthy`). All'avvio il back-end si connette a MongoDB ed
esegue il seed dei dati di test (solo se il database è vuoto). Le istruzioni dettagliate sono
in `README.txt`. Grazie a questo servizio evitiamo errori del back-end dovuti al server MongoDB non ancora 
pronto. 

---

## 3. Modellazione dei dati

Il database utilizzato è un database NoSQL introdotto a lezione, ovvero MongoDB. Abbiamo scelto un database NoSQL di tipo documentale per la sua flessibilità e per la sua predisposizione a questo tipo di progetto: infatti i dati principali gestiti dall'applicazione sono le pratiche di mobilità, che possono essere rappresentate come grandi documenti, una sorta di cartella per ogni pratica contenente tutto ciò che le appartiene. Come motivazione secondaria c'era anche la volontà di metterci in gioco, provando a utilizzare un DB NoSQL, non avendolo mai usato finora, rispetto a un DB relazionale, che già utilizziamo per il progetto di Basi di Dati e con cui abbiamo già esperienza. 
Il modello dei dati è composto da tre collezioni, generate dai tre modelli Mongoose:
`users`, `hostinstitutions` e `mobilityapplications`. La scelta è di **incorporare**
(embedding) nella pratica tutti i dati che le appartengono - mappature esami, versioni dei
documenti, revisioni e modifiche - perché sono fortemente legati al ciclo di vita della
pratica e vengono quasi sempre letti e scritti insieme ad essa. In questo modo sfruttiamo appieno la natura documentale di MongoDB, ben adatta alla struttura delle pratiche di mobilità.

Nei sottocapitoli seguenti vengono descritte in dettaglio le varie collezioni.

### 3.1 Collezione `users`

Rappresenta tutti gli utenti, distinti dal campo `role`. La password non è salvata in chiaro:
si conserva solo il `salt` casuale e il `digest` (vedi sezione 5).

| Campo | Tipo | Note |
|---|---|---|
| `_id` | ObjectId | identificatore |
| `name`, `surname` | String | nome e cognome |
| `mail` | String | univoca, usata per il login |
| `role` | String | `student` \| `academic_coordinator` \| `overseas_staff` |
| `salt`, `digest` | String | sale e hash della password |
| `studentID` | String | solo studenti, univoco |
| `degreeProgram` | String | solo studenti |
| `department` | String | solo docenti referenti |

Esempio di documento:

```json
{
  "_id": "6a3a...e796",
  "name": "Mario",
  "surname": "Rossi",
  "mail": "mario.rossi@stud.unive.it",
  "role": "student",
  "studentID": "VR100001",
  "degreeProgram": "Computer Science",
  "salt": "9f1c...",
  "digest": "b27a..."
}
```

### 3.2 Collezione `hostinstitutions`

È la lista predefinita delle sedi partner tra cui lo studente sceglie.

| Campo | Tipo | Note |
|---|---|---|
| `_id` | ObjectId | identificatore |
| `name` | String | univoco |
| `country` | String | paese |
| `city` | String | città |
| `website` | String | opzionale |

```json
{
  "_id": "6a3a...e771",
  "name": "Technical University of Munich",
  "country": "Germany",
  "city": "Munich",
  "website": "https://www.tum.de"
}
```

### 3.3 Collezione `mobilityapplications`

È il documento centrale dell'applicazione. Contiene i riferimenti a studente, referente e
sede, i dati della pratica, lo stato complessivo e quattro array di sotto-documenti.

| Campo | Tipo | Note |
|---|---|---|
| `student` | ObjectId -> `users` | proprietario |
| `coordinator` | ObjectId -> `users` | docente referente |
| `hostInstitution` | ObjectId -> `hostinstitutions` | sede scelta |
| `academicYear` | String | es. `"2025/2026"` |
| `mobilityPeriod` | String | `first_semester` \| `second_semester` \| `full_year` |
| `status` | String | stato complessivo (vedi sotto) |
| `examMappings` | array | mappature esame (sotto-documento) |
| `documentVersions` | array | versioni dei documenti caricati (LA e ToR) |
| `laReviews` | array | revisioni del Learning Agreement |
| `laModifications` | array | modifiche proposte durante la mobilità |
| `preDepartureCompletedAt/By` | Date / ObjectId | completamento pre-partenza |
| `actualArrivalDate`, `actualDepartureDate` | Date | date effettive |
| `closedAt/By` | Date / ObjectId | chiusura |
| `canceledAt/By`, `cancelReason` | Date / ObjectId / String | annullamento |

Lo `status` è il cuore del workflow e può assumere i valori:
`created`, `waiting_for_la_approval`, `learning_agreement_approved`,
`pre_departure_completed`, `mobility_in_progress`, `under_exam_recognition`,
`exam_recognition_completed`, `closed`, `canceled`.

**Sotto-documento `examMappings`** - corrispondenza tra un esame estero e uno di Ca' Foscari,
con il riconoscimento del referente:

| Campo | Tipo | Note |
|---|---|---|
| `foreingCourseCode/Title/Credits` | String/String/Number | corso estero |
| `homeCourseCode/Title/Credits` | String/String/Number | corso Ca' Foscari |
| `gradeObtained`, `examDate` | String / Date | voto e data, inseriti dopo il rientro |
| `recognitionDecision` | String | `pending` \| `approved` \| `rejected` |
| `recognitionNote`, `recognitionDate`, `recognitionReviewedBy` | String/Date/ObjectId | esito della revisione |

**Sotto-documento `documentVersions`** - metadati di ogni file caricato (il file vero è su
filesystem): `filePath`, `fileName`, `documentType` (`learning_agreement` \|
`transcript_of_records`), `versionNumber`, `uploadedBy`, `uploadedAt`. Mantenere tutte le
versioni realizza la **storia dei documenti** (una delle estensioni suggerite dalla consegna).

**Sotto-documento `laReviews`** - revisione di una versione del LA: `documentVersionId`,
`decision`, `motivation` (obbligatoria se `rejected`), `reviewedBy`, `reviewedAt`.

**Sotto-documento `laModifications`** - modifica proposta durante la mobilità: `description`,
`status`, `newDocumentVersionId` (il nuovo LA allegato), `previousExamMappings` (snapshot
della mappatura precedente per poterla ripristinare in caso di rifiuto), `proposedBy`,
`proposedAt`, e in revisione `reviewedBy`, `reviewedAt`, `motivation`.

Esempio (ridotto) di documento `mobilityapplications`:

```json
{
  "_id": "6a3a...e79f",
  "student": "6a3a...e796",
  "coordinator": "6a3a...e760",
  "hostInstitution": "6a3a...e771",
  "academicYear": "2025/2026",
  "mobilityPeriod": "second_semester",
  "status": "pre_departure_completed",
  "examMappings": [
    {
      "foreingCourseCode": "CC2006", "foreingCourseTitle": "Database Systems", "foreingCourseCredits": 6,
      "homeCourseCode": "CT0371", "homeCourseTitle": "Basi di Dati", "homeCourseCredits": 6,
      "recognitionDecision": "approved", "recognitionDate": "2025-11-10T00:00:00.000Z"
    }
  ],
  "documentVersions": [
    {
      "filePath": "uploads/learning_agreements/6a3a...e79f_1759.pdf",
      "fileName": "learning_agreement_v1.pdf",
      "documentType": "learning_agreement",
      "versionNumber": 1,
      "uploadedBy": "6a3a...e796",
      "uploadedAt": "2025-10-01T00:00:00.000Z"
    }
  ],
  "laReviews": [
    { "documentVersionId": "...", "decision": "approved", "reviewedBy": "6a3a...e760" }
  ],
  "laModifications": [],
  "preDepartureCompletedAt": "2025-11-15T00:00:00.000Z",
  "preDepartureCompletedBy": "6a3a...e75a"
}
```

---

## 4. Struttura delle API REST

Tutte le API sono sotto il prefisso `/api`. Il formato è JSON. Le risposte di errore hanno
una forma uniforme, prodotta da un middleware finale:

```json
{ "error": true, "statusCode": 400, "errormessage": "messaggio descrittivo" }
```

L'autenticazione avviene con token JWT inviato nell'header `Authorization: Bearer <token>`
(vedi sezione 5). 
Una descrizione formale in formato OpenAPI è disponibile nel file
`backend/openapi_ca-mobility.yaml`. Abbiamo deciso di creare questo file principalmente per aiutarci nella scrittura del front-end, avendo uno schema chiaro di tutta l'architettura delle API da noi sviluppate, oltre che per usarlo come strumento di appoggio per eseguire il debug e verificare la correttezza di tutti gli aspetti delle API.

### 4.1 Elenco degli endpoint

Qui sotto è rappresentata una tabella con tutti gli endpoint da noi sviluppati, con il metodo, il tipo di ruolo/autenticazione richiesto e una breve descrizione.

"autorizzati" significa che vale la regola di ownership della sezione 5: lo studente solo le
proprie pratiche, il referente solo quelle di cui è referente, lo staff tutte.

| Metodo | Endpoint | Ruolo richiesto | Descrizione |
|:------|:-----------------------------------------------|:--------|:-----------------|
| GET | `/api/` | pubblico | info sull'API e lista endpoint |
| POST | `/api/login` | pubblico (Basic) | login, restituisce il JWT |
| GET | `/api/users/me` | autenticato | dati dell'utente loggato |
| GET | `/api/users?role=` | autenticato | lista utenti, filtrabile per ruolo |
| GET | `/api/institutions?country=` | autenticato | lista sedi, filtrabile per paese |
| POST | `/api/institutions` | staff | crea una sede |
| DELETE | `/api/institutions/:id` | staff | elimina una sede |
| GET | `/api/applications` | autenticato | lista pratiche filtrata per ruolo |
| POST | `/api/applications` | studente | crea una pratica |
| GET | `/api/applications/:id` | autorizzati | dettaglio pratica |
| GET | `/api/applications/:id/documents` | autorizzati | storico documenti |
| PATCH | `/api/applications/:id/dates` | studente | date di arrivo/partenza |
| PATCH | `/api/applications/:id/pre-departure` | staff | completa la pre-partenza |
| PATCH | `/api/applications/:id/close` | staff | chiude la pratica |
| PATCH | `/api/applications/:id/cancel` | studente/staff | annulla la pratica |
| GET | `/api/applications/:id/exams` | autorizzati | lista mappature esame |
| POST | `/api/applications/:id/exams` | studente | aggiunge una mappatura |
| PATCH | `/api/applications/:id/exams/:examId` | studente | modifica una mappatura (pre-partenza) |
| DELETE | `/api/applications/:id/exams/:examId` | studente | elimina una mappatura (pre-partenza) |
| PATCH | `/api/applications/:id/exams/:examId/grade` | studente | inserisce voto e data |
| PATCH | `/api/applications/:id/exams/:examId/approve` | referente | approva/rifiuta il riconoscimento |
| GET | `/api/applications/:id/learning_agreement` | autorizzati | scarica l'ultima versione del LA (PDF) |
| POST | `/api/applications/:id/learning_agreement` | studente | carica una versione del LA |
| PATCH | `/api/applications/:id/learning_agreement/review` | referente | approva/rifiuta il LA |
| GET | `/api/applications/:id/learning_agreement/modifications` | autorizzati | lista proposte di modifica |
| POST | `/api/applications/:id/learning_agreement/modifications` | studente | propone una modifica (nuovo LA) |
| PATCH | `/api/applications/:id/learning_agreement/modifications/:modId/review` | referente | approva/rifiuta una modifica |
| GET | `/api/applications/:id/transcript` | autorizzati | scarica l'ultima versione del ToR (PDF) |
| POST | `/api/applications/:id/transcript` | studente | carica il ToR |


### 4.2 Esempi di scambio

Qui sotto sono rappresentati alcuni esempi di scambio tra un client e il server API REST:

**Login** - `POST /api/login` con header HTTP Basic (`Authorization: Basic base64(mail:password)`),
corpo vuoto. Risposta:

```json
{ "error": false, "errormessage": "", "token": "eyJhbGciOiJIUzI1NiIs..." }
```

**Creazione di una pratica** - `POST /api/applications` (token studente):

```json
{
  "coordinator": "6a3a...e760",
  "hostInstitution": "6a3a...e771",
  "academicYear": "2025/2026",
  "mobilityPeriod": "first_semester",
  "examMappings": [
    {
      "foreingCourseCode": "1DT060", "foreingCourseTitle": "Algorithms", "foreingCourseCredits": 7.5,
      "homeCourseCode": "CT0204", "homeCourseTitle": "Algoritmi e Strutture Dati", "homeCourseCredits": 6
    }
  ]
}
```

Risposta `201`:

```json
{ "error": false, "errormessage": "", "id": "6a3a...e7aa", "application": { "...": "..." } }
```

**Revisione del Learning Agreement** - `PATCH /api/applications/:id/learning_agreement/review`
(token referente):

```json
{ "decision": "rejected", "motivation": "Mappatura incompleta: aggiungere i CFU mancanti." }
```

**Upload di un documento** - `POST /api/applications/:id/learning_agreement` è una richiesta
`multipart/form-data` con il campo `file` contenente il PDF. Il back-end accetta solo
`application/pdf` fino a 10 MB. Salva il file in `uploads/learning_agreements/` e aggiunge una
nuova `documentVersions` al documento della pratica.

---

## 5. Autenticazione e autorizzazione

Questa sezione descrive le tecnologie e le scelte architetturali dei sistemi di autenticazione e autorizzazione da noi utilizzati per la nostra applicazione.

### 5.1 Password

Le password ovviamente non sono salvate in chiaro. Alla creazione dell'utente si genera un `salt`
casuale (16 byte esadecimali) e si calcola il `digest` con HMAC-SHA512 della password usando
il salt come chiave. In fase di login si ricalcola lo stesso HMAC e si confronta con il
`digest` salvato. Salt e digest non vengono mai restituiti dalle API.

### 5.2 Login e JWT

Il login è gestito con **Passport** (strategia HTTP Basic): `POST /api/login` riceve le
credenziali nell'header `Authorization: Basic ...`. Se sono valide, si firma un **JSON Web
Token** (algoritmo HS256, scadenza 3 ore) con payload `{ mail, role, id }` e lo si restituisce
al client.

Il front-end salva il token nel **localStorage** del browser  e lo invia su ogni chiamata successiva nell'header `Authorization: Bearer
<token>`. Lato server l'header viene verificato dal middleware `express-jwt`, che decodifica
il token e popola `req.auth` con `{ mail, role, id }`.
Abbiamo scelto di salvare il token nel localStorage, e non in un cookie, per prevenire problemi di CSRF (Cross-Site Request Forgery): poiché il token viene aggiunto manualmente all'header Authorization dall'interceptor e non inviato automaticamente dal browser come avverrebbe con un cookie, le richieste cross-site non possono sfruttare le credenziali dell'utente. Di contro, questa scelta espone al rischio di XSS: uno script malevolo iniettato nella pagina potrebbe leggere il localStorage. Per questo, in un contesto con dati reali sensibili, un possibile miglioramento del progetto sarebbe optare per cookie httpOnly affiancati da una protezione anti-CSRF.


Il flusso completo di autenticazione è il seguente:

```
1. POST /api/login  (Basic mail:password)
2. il server valida le credenziali e firma il JWT  -->  { token }
3. il front-end salva il token nel localStorage
4. ogni chiamata REST include  Authorization: Bearer <token>
5. express-jwt verifica la firma e popola req.auth
6. i middleware di ruolo/ownership decidono se la richiesta è permessa
```

### 5.3 Autorizzazione

L'autorizzazione è su due livelli, realizzati con dei middleware personalizzati:

- **Per ruolo**: `ensureStudentRole`, `ensureCoordinatorRole`, `ensureStaffRole` controllano
  che `req.auth.role` sia quello richiesto dall'endpoint (es. solo lo staff può completare la
  pre-partenza, solo lo studente può creare una pratica).
- **Per appartenenza (ownership)**: `ensureAuthorized` verifica che l'utente possa accedere
  alla specifica pratica indicata nell'URL: lo staff vede tutto, il referente solo le pratiche
  di cui è referente, lo studente solo le proprie. Su queste regole si basa anche il filtraggio
  della lista pratiche (`GET /api/applications`).

Questa scelta tiene la logica dei permessi fuori dalle singole route e la rende coerente
in tutta l'applicazione.

---

## 6. Front-end Angular

Il front-end consiste in una single-page application scritta utilizzando il framework **Angular 19** con componenti **standalone**. L'organizzazione del codice sorgente è per funzionalità (`core`, `shared`, `features`).

### 6.1 Struttura del codice sorgente Front-end

```
src/app/
  app.component.*           shell con la navbar e il <router-outlet>
  app.config.ts             provider (router, HttpClient con interceptor)
  app.routes.ts             definizione delle route
  core/
    services/auth.service.ts        login, logout, profilo utente, stato reattivo
    guards/guards.component.ts       authGuard: protegge le route autenticate
    interceptors/jwt.interceptor.ts  aggiunge il Bearer token e gestisce il 401
    components/navbar/               barra di navigazione per ruolo
  shared/models/                     interfacce TypeScript (User, MobilityApplication, ...)
  features/
    auth/pages/login/                pagina di login
    dashboard/pages/dashboard-main/  dashboard con statistiche e notifiche
    applications/
      pages/application-new/         creazione pratica
      pages/application-detail/      dettaglio pratica + tutte le azioni di workflow
        modification-form/           componente figlio per proporre modifiche al LA
      services/application.service.ts client REST verso il back-end
    institutions/pages/institution-list/  elenco e gestione delle sedi
```

### 6.2 Componenti

- **LoginComponent**: form reattivo di login. In caso di errore mostra un messaggio chiaro.
- **NavbarComponent**: mostra le voci di menu in base al ruolo. Si aggiorna in automatico al
  login/logout grazie a uno stato reattivo (`BehaviorSubject`) nel servizio di autenticazione.
- **DashboardMainComponent**: elenca le pratiche visibili all'utente, con filtro per stato,
  contatori per stato e, per lo staff, riepiloghi per paese e per sede ospitante. Mostra anche
  delle notifiche con le azioni che spettano all'utente (estensioni: dashboard e notifiche).
- **ApplicationNewComponent**: form di creazione con la mappatura esami a righe
  aggiungibili/removibili.
- **ApplicationDetailComponent**: è la pagina principale di lavoro. Mostra dati, mappatura
  esami, documenti e, in base a ruolo e stato, le azioni disponibili (upload LA, revisione,
  pre-partenza, date, voti, riconoscimento, modifiche, chiusura, annullamento).
- **ModificationFormComponent**: componente figlio per proporre una modifica al LA durante la
  mobilità (nuovo file + nuova mappatura).
- **InstitutionListComponent**: elenco delle sedi. Lo staff può crearne ed eliminarne.

### 6.3 Servizi, guardie, interceptor, route

- **AuthService**: incapsula login, logout e recupero del profilo. Mantiene lo stato reattivo
  dell'utente loggato (`currentUser$`).
- **ApplicationService**: raccoglie tutte le chiamate REST verso il back-end (pratiche, esami,
  documenti, istituzioni, ecc.), così i componenti non costruiscono URL a mano.
- **authGuard**: impedisce l'accesso alle route protette se non c'è un token.
- **jwtInterceptor**: aggiunge automaticamente l'header `Authorization` a ogni richiesta e, se
  il server risponde `401`, cancella il token e riporta al login.
- **Route**: `/login`, `/dashboard`, `/applications/new`, `/applications/:id`,
  `/institutions`. Le route protette usano `authGuard`. Un percorso non valido reindirizza al
  login.

### 6.4 Stile grafico

Per lo stile grafico dell'applicazione abbiamo utilizzato la libreria **Bootstrap 5**, sfruttando gli elementi standard della libreria con una sola piccola personalizzazione, ovvero impostando come colore primario del tema il rosso di Ca' Foscari (modifica in `styles.css`). Le pagine usano le classi Bootstrap direttamente nel template, quindi i CSS dei singoli componenti sono quasi sempre vuoti.

Abbiamo scelto questa soluzione per evitare di dover gestire completamente a mano l'aspetto grafico del front-end: dato che l'obiettivo del progetto è costruire un web server robusto e un front-end single-page che si interfacci con esso, e non tanto l'aspetto estetico, usare Bootstrap e le sue classi standard è per noi un'ottima soluzione per rendere comunque l'aspetto del front-end completo e professionale, senza troppe complicazioni. Un possibile sviluppo futuro è quello di ristrutturare l'aspetto grafico usando meno classi di Bootstrap e creando uno stile totalmente personalizzato, per dare più identità all'applicazione e renderla meno standard.

---

## 7. Flussi d'uso per ruolo (con screenshots)

Di seguito i tre flussi tipici d'uso dell'applicazione a seconda del ruolo dell'utente. I dati di test del seed permettono di mostrare dal vivo ogni
passaggio (sezione 8.2). Gli screenshot sono riportati di seguito, divisi per ruolo.

L'accesso avviene dalla pagina di login, comune a tutti i ruoli:

![Pagina di login. Il riquadro "Demo accounts" mostra le credenziali di tre account demo precaricati dal seed.](screenshots/login.png){width=70%}

### 7.1 Studente

1. Login con un account studente (es. `mario.rossi@stud.unive.it`).
2. Dalla dashboard, "Nuova Pratica": sceglie anno, sede, periodo, referente e compila la
   mappatura esami.
3. Nel dettaglio della pratica carica il Learning Agreement (PDF): lo stato passa a
   `waiting_for_la_approval`.
4. Dopo l'approvazione e la pre-partenza, inserisce le date effettive di arrivo/partenza.
5. Durante la mobilità può proporre una modifica al LA. Dopo il rientro carica il Transcript
   of Records e inserisce voti e date degli esami.

![Dashboard dello studente: elenco delle proprie pratiche, contatori per stato e notifiche con le azioni da compiere.](screenshots/Student/dashboard.png){width=70%}

![Creazione di una pratica: scelta di referente, anno accademico e sede ospitante.](screenshots/Student/nuova-pratica.png){width=70%}

![Dettaglio di una pratica nello stato `created`: caricamento del Learning Agreement, aggiunta della mappatura esami e annullamento.](screenshots/Student/dettaglio-pratica.png){width=70%}

![Mappatura esami inserita e Learning Agreement caricato: la pratica passa a `waiting_for_la_approval`.](screenshots/Student/mappatura-e-la-caricato.png){width=70%}

![Dopo il rientro: lo studente compila in linea, per ogni esame, voto e data e salva.](screenshots/Student/registrazione-voti.png){width=70%}

![Durante la mobilità: proposta di modifica al Learning Agreement (motivazione, nuovo PDF e mappatura aggiornata).](screenshots/Student/proposta-modifica-la.png){width=70%}

### 7.2 Docente referente

1. Login con un account referente (es. `elena.martinelli@unive.it`).
2. Vede solo le pratiche di cui è referente. Apre una pratica in attesa.
3. Visualizza il Learning Agreement e approva o rifiuta (con motivazione obbligatoria in caso
   di rifiuto). Approva la mappatura esami.
4. Durante la mobilità approva/rifiuta le proposte di modifica (in caso di rifiuto la
   mappatura precedente viene ripristinata).
5. Dopo il rientro riconosce gli esami insieme ai voti del Transcript.

![Revisione del Learning Agreement e della mappatura esami: il referente approva o rifiuta (con motivazione).](screenshots/Coordinator/revisione-la.png){width=70%}

![Durante la mobilità: approvazione o rifiuto di una modifica proposta (in caso di rifiuto la mappatura precedente viene ripristinata).](screenshots/Coordinator/revisione-modifica-la.png){width=70%}

![Dopo il rientro: riconoscimento degli esami con i voti del Transcript (approvato, rifiutato con motivazione, in attesa).](screenshots/Coordinator/riconoscimento-esami.png){width=70%}

### 7.3 Ufficio Overseas

1. Login con un account staff (es. `roberto.ferrari@unive.it`).
2. Vede tutte le pratiche. La dashboard offre i riepiloghi per stato, paese e sede.
3. Quando il LA è approvato e i dati sono completi, registra il completamento della
   pre-partenza.
4. Quando il Transcript è caricato e tutti gli esami sono riconosciuti, chiude la pratica.
5. Può anche annullare una pratica e gestire l'elenco delle sedi partner.

![Dashboard dell'ufficio Overseas: riepiloghi per stato, paese e sede ospitante, con filtro per stato.](screenshots/Staff/dashboard.png){width=70%}

![Pratica con LA ed esami approvati: l'ufficio registra il completamento della pre-partenza.](screenshots/Staff/pre-partenza.png){width=70%}

![Pratica con Transcript caricato ed esami riconosciuti: l'ufficio chiude la pratica.](screenshots/Staff/chiusura.png){width=70%}

![Gestione delle sedi partner (creazione ed eliminazione). L'eliminazione di una sede ancora usata da una pratica viene bloccata con un messaggio di errore (controllo di integrità referenziale).](screenshots/Staff/gestione-sedi.png){width=70%}

---

## 8. Scelte di design e relative motivazioni

### 8.1 Un unico documento per la pratica (embedding)

Mappature esami, versioni dei documenti, revisioni e modifiche sono **incorporate** nel
documento della pratica invece di stare in collezioni separate. Sono dati che esistono solo
in funzione della pratica e che si leggono e scrivono quasi sempre insieme ad essa: tenerli
embedded evita join applicativi, rende atomico l'aggiornamento dello stato e semplifica il
codice delle route. Questo permette anche di sfruttare la natura documentale di MongoDB.

### 8.2 Lo stato come motore del workflow

Ogni pratica ha un `status` con un insieme chiuso di valori. Tutte le transizioni sono
controllate lato server: ogni endpoint verifica che lo stato corrente permetta l'operazione
(es. non si possono inserire le date prima della pre-partenza, non si può chiudere una pratica
che non è in `exam_recognition_completed`). Questo permette di garantire in modo semplice che non vengano saltate fasi del flusso di un'applicazione.

### 8.3 Ripristino in caso di modifica rifiutata

Quando lo studente propone una modifica durante la mobilità, si salva uno **snapshot** della
mappatura esami corrente (`previousExamMappings`) prima di applicare quella nuova. Se il
referente rifiuta, la mappatura precedente e il LA precedente vengono ripristinati esattamente
com'erano (e il nuovo PDF caricato viene rimosso dal disco). Così il rifiuto non lascia la
pratica in uno stato intermedio.

### 8.4 Archiviazione dei PDF

Abbiamo scelto di **salvare i file sul
filesystem del back-end e i soli metadati nel database** (percorso, nome, versione, autore,
data), invece di salvare i byte dentro MongoDB. È la soluzione più semplice ed efficiente per
file di questo tipo, oltre a non appesantire il container di MongoDB. Per evitare che i file vadano persi al
riavvio del container, la cartella `uploads/` è montata su un volume Docker dedicato, con lo
stesso ciclo di vita del volume di MongoDB. Mantenendo tutte le versioni si ottiene anche lo
**storico dei documenti**. 

### 8.5 Dati di test (seed)

All'avvio, se il database è vuoto, il back-end lo popola con un dataset che contiene **almeno
una pratica in ogni stato del ciclo di vita**, oltre ai casi particolari (LA rifiutato e
ricaricato, modifica in attesa, modifica approvata, riconoscimento rifiutato, annullamenti).
I tre account demo mostrati nella pagina di login hanno tutti i dati sufficienti per mostrare ogni singola funzionalità e aspetto del progetto. Questo permette di testare e di mostrare facilmente, in una demo, l'intera applicazione.

---

## 9. Uso degli strumenti di AI

Durante lo sviluppo del progetto ho usato due strumenti di AI, per compiti diversi, con l'obiettivo di ottimizzare i tempi di sviluppo, eliminando le ridondanze nella scrittura del codice e avendo strumenti in più per effettuare test e debug, oltre che per la documentazione del codice e delle API.

- **GitHub Copilot (student)** (integrato in VS Code), usato per il **completamento del codice "a tab"**
  durante la scrittura. È servito soprattutto a velocizzare la stesura di parti ripetitive
  (firme delle route, blocchi di validazione, chiamate del servizio Angular) e la stesura dei commenti nel codice, suggerendo la riga successiva mentre si scriveva. Non si è quindi trattato di "vibe coding", ma di un'assistenza alla scrittura del codice completamente supervisionata.

- **Claude Code**, usato per attività più specifiche:
  - **debug e ricerca di errori**: ho creato vari script di test per verificare le route e la sicurezza del back-end e per individuare errori e sviste logiche, spesso difficili da identificare in linguaggi non compilati come TypeScript/JavaScript, soprattutto una volta raggiunta una dimensione del progetto medio-grande.
  - **generazione del contratto OpenAPI** a partire dalle route già implementate: avere un
    contratto ben definito ha **facilitato la scrittura del front-end** e il test manuale di tutte le route API. È stato inoltre **riutilizzato anche per il progetto di Basi di Dati**, che condivide lo stesso scenario: questo mi ha permesso di implementare un back-end con lo stesso contratto API e quindi di riutilizzare il front-end Angular scritto per questo progetto senza apportarvi alcuna modifica (plug-and-play).
  - **generazione dei dati di seed** per popolare il database con tutti i dati utili a coprire qualsiasi tipo di stato e scenario possibile dell'applicazione, sia per trovare eventuali bug sia per disporre di una demo completa del progetto.

In sintesi, Copilot l'ho utilizzato per accelerare la scrittura del codice (in molti aspetti ripetitivo), mentre Claude l'ho usato per migliorare il processo di debug, la generazione dei test, del contratto API e la creazione di un dataset demo.

Tutto il codice autocompletato e/o generato dall'AI è sempre stato supervisionato totalmente da me in tempo reale, verificandone ogni aspetto e funzionamento.

Ritengo che il tipo di utilizzo che ho fatto dell'AI in questo progetto sia un ottimo modo di integrare gli strumenti di AI durante lo sviluppo. Penso infatti che l'AI debba essere uno strumento di supporto: da un lato per velocizzare quei lavori ripetitivi e automatizzabili una volta presa una decisione di design del codice/del progetto (autocompletamento delle route, seed del database). Dall'altro, per aiutare in ambiti in cui l'essere umano è più limitato, come il debug, dove certi errori sono spesso quasi invisibili e difficili da trovare una volta raggiunta una certa dimensione del progetto, specialmente in linguaggi come TypeScript/JavaScript (nonostante le ottimizzazioni di controllo del codice introdotte da TypeScript).

---

## 10. Avvio

Le istruzioni complete sono nel file `README.txt`, come richiesto dalla consegna del progetto.

---

## 11. Possibili sviluppi futuri

A fine sviluppo del progetto, sono emersi diversi possibili miglioramenti, alcuni dei quali già accennati nei capitoli precedenti. Di seguito sono raccolti in un unico elenco.

- **Notifiche in tempo reale**: il back-end inizializza già un server Socket.io (sezione 2.1), predisposto ma non ancora sfruttato. Un naturale sviluppo è usarlo per avvisare gli utenti in tempo reale quando una pratica cambia stato o richiede una loro azione (es. un Learning Agreement da revisionare), senza dover ricaricare la pagina.
- **Sicurezza dell'autenticazione**: come discusso nella sezione 5.2, in un contesto con dati reali sensibili si potrebbe spostare il token in un cookie `httpOnly` affiancato da una protezione anti-CSRF.
- **Restyling dell'interfaccia**: come accennato nella sezione 6.4, ridurre la dipendenza dalle classi standard di Bootstrap e creare uno stile personalizzato, per dare più identità all'applicazione.
- **Ricerca, filtri e paginazione**: man mano che il numero di pratiche cresce, aggiungere ricerca testuale, filtri combinati e paginazione nelle liste, oltre al filtro per stato già presente.
- **Validazione avanzata degli upload**: oltre al controllo del tipo e della dimensione del file, aggiungere una verifica più approfondita del contenuto dei PDF caricati.

Voglio far notare che sono tutti miglioramenti che, grazie alla struttura e al design del progetto, possono essere implementati in futuro mettendo mano solo al codice strettamente legato al miglioramento da realizzare (alcuni hanno già una predisposizione pronta nel codice), mostrando così una buona astrazione, modularità e quindi manutenibilità del codice.


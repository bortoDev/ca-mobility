----------------------------------------------------------------------------------
progetto TAW a.a. 2025/2026
Andrea Matteazzi, Andrei Stetco, Filippo Bortolato
Guida alla compilazione e all'avvio del programma
----------------------------------------------------------------------------------

Il sistema è composto da tre componenti, ognuno in un proprio container Docker:

  - backend   : API REST in Node.js + Express + TypeScript   (porta 8080)
  - frontend  : single-page application Angular 19            (porta 4200)
  - mongo-taw : database MongoDB 6                            (porta 27017)

------------------------------------------------------------------------------
1) AVVIO CON DOCKER COMPOSE (consigliato)
------------------------------------------------------------------------------

Per semplicità di utilizzo abbiamo predisposto un docker compose per avviare
l'intero sistema.

Requisiti: Docker con il plugin "docker compose".

Dalla cartella radice del progetto (quella che contiene docker-compose.yml):

    docker compose up --build

Al primo avvio installa automaticamente le dipendenze necessarie e compila il
codice TypeScript prima di avviare il sistema, quindi può richiedere qualche
minuto. All'avvio il backend si connette in automatico a MongoDB e PRECARICA i
dati di test, se non sono già presenti.
Una volta terminato l'avvio, il sistema si può utilizzare ai seguenti indirizzi:

    http://localhost:4200        -> interfaccia front end scritta con framework Angular
    http://localhost:8080/api    -> radice delle API REST esposte dal server

Per fermare tutto:        docker compose down
Per azzerare il DB:       docker compose down -v   (rimuove il volume di MongoDB e
                          al riavvio i dati di test vengono ricreati da zero)

------------------------------------------------------------------------------
2) VARIABILI D'AMBIENTE
------------------------------------------------------------------------------

Il backend usa tre variabili d'ambiente:

  - JWT_SECRET  : chiave segreta per firmare i token JWT
  - MONGO_URI   : indirizzo di connessione al database MongoDB
  - PORT        : porta su cui il backend resta in ascolto (8080)

Sono tutte nel file backend/.env, già incluso e precompilato per semplicità. Il file
viene usato sia con Docker sia senza:

  - con Docker il valore di MONGO_URI è già corretto (host "mongo-taw"), quindi
    non c'è nulla da configurare;
  - per l'avvio manuale (senza Docker) va impostato su localhost, es.
    MONGO_URI=mongodb://localhost:27017/ca-mobility.

I valori si possono comunque modificare secondo necessità. 

------------------------------------------------------------------------------
3) CREDENZIALI DI TEST (precaricate dal seed)
------------------------------------------------------------------------------

Tre account demo, mostrati per semplicità d'uso anche nella pagina di login,
coprono tutto il flusso: con questi si possono vedere e provare tutte le
funzionalità e tutti gli stati previsti dal sistema.

  Ufficio Overseas (staff):
    roberto.ferrari@unive.it          staff123

  Docente referente (coordinatore):
    elena.martinelli@unive.it         coord123

  Studente:
    mario.rossi@stud.unive.it         student123

Esistono anche altri utenti, con pratiche "di contorno" per rendere più
completo il sistema.

------------------------------------------------------------------------------
4) AVVIO SENZA DOCKER COMPOSE
------------------------------------------------------------------------------

Requisiti: Node.js 22+, un'istanza MongoDB in ascolto su localhost:27017.

Backend (terminale 1):

    cd backend
    # le variabili d'ambiente sono nel file .env (vedi sezione 2)
    npm ci
    npm run compile        # TypeScript -> dist/
    npm start              # avvia http://localhost:8080 e popola il DB

Frontend (terminale 2):

    cd frontend/app-frontend
    npm ci
    npm start              # ng serve, apre http://localhost:4200

------------------------------------------------------------------------------
5) NOTE UTILI
------------------------------------------------------------------------------

- L'autenticazione usa JSON Web Token: POST /api/login con credenziali HTTP
  Basic restituisce un JWT, che il front end salva nel localStorage e invia
  come "Authorization: Bearer <token>" a ogni richiesta.
- I PDF caricati (Learning Agreement / Transcript of Records) sono salvati sul
  filesystem del backend in backend/uploads/, mentre i metadati e lo storico
  delle versioni sono conservati in MongoDB.
- La descrizione OpenAPI dell'API REST è in backend/openapi_ca-mobility.yaml.

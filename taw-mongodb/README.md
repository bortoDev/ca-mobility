# CA-Mobility — Gestione della mobilità Overseas

Applicazione web full-stack per gestire l'intero iter della **mobilità internazionale
(Overseas)** dell'Università Ca' Foscari di Venezia: i periodi di studio che uno studente
svolge presso un ateneo partner extra-europeo.

Progetto realizzato per il corso di **Tecnologie e Applicazioni Web**.

## Cosa fa

Il sistema segue le tre fasi dell'iter amministrativo e modella **tre ruoli** con permessi
diversi — *studente*, *docente referente* e *ufficio Overseas*:

1. **Prima della partenza** — lo studente crea la candidatura, mappa gli esami esteri su
   quelli del proprio piano di studi e carica il Learning Agreement; il referente approva
   o rifiuta.
2. **Durante la mobilità** — lo studente inserisce le date effettive e può proporre
   modifiche al Learning Agreement.
3. **Dopo il rientro** — lo studente carica il Transcript of Records; il referente
   riconosce gli esami e l'ufficio chiude la pratica.

## Stack tecnologico

| Componente | Tecnologia |
|---|---|
| Front-end | Angular 19 (SPA) |
| Back-end | Node.js + Express + TypeScript |
| Database | MongoDB (Mongoose) |
| Autenticazione | JWT + Passport, autorizzazione per ruolo |
| Realtime / upload | Socket.io, upload documenti (Multer) |
| Infrastruttura | Docker (un container per componente) |

Il contratto delle API è descritto in [`backend/openapi_ca-mobility.yaml`](backend/openapi_ca-mobility.yaml).

## Avvio rapido (Docker)

```bash
cp backend/.env.example backend/.env   # configura le variabili
docker compose up --build
```

- Front-end: http://localhost:4200
- API: http://localhost:8080

## Crediti

Progetto di gruppo: **Andrea Matteazzi**, Andrei Stetco, Filippo Bortolato — Università Ca' Foscari di Venezia.

# CA-Mobility — Gestione della mobilità Overseas

Applicazione web full-stack per gestire l'iter della **mobilità internazionale (Overseas)**
dell'Università Ca' Foscari di Venezia: candidatura, Learning Agreement, riconoscimento
degli esami al rientro.

Abbiamo sviluppato **la stessa applicazione due volte**, per due corsi diversi, con due
back-end diversi e **lo stesso front-end Angular**. Le due versioni condividono un
contratto API (OpenAPI): per questo il front-end funziona con entrambe senza modifiche.

![Dashboard dello studente](taw-mongodb/documentation/905842/screenshots/Student/dashboard.png)

## Le due versioni

| | [`taw-mongodb/`](taw-mongodb/) | [`basi-di-dati-sql/`](basi-di-dati-sql/) |
|---|---|---|
| Corso | Tecnologie e Applicazioni Web | Basi di Dati |
| Back-end | Node.js + Express + TypeScript | Python + Flask + SQLAlchemy |
| Database | MongoDB (NoSQL, Mongoose) | SQLite (relazionale) |
| Front-end | Angular 19 (SPA) | lo stesso front-end Angular |
| Extra | JWT + Passport, Socket.io, upload documenti | progettazione concettuale e logica del DB |
| Avvio | `docker compose up --build` | `docker compose up --build` |

## Cosa fa

Il sistema modella **tre ruoli** con permessi diversi: *studente*, *docente referente* e
*ufficio Overseas*. Segue le tre fasi dell'iter:

1. **Prima della partenza.** Lo studente crea la candidatura, mappa gli esami esteri su
   quelli del suo piano di studi e carica il Learning Agreement. Il referente lo approva
   o lo rifiuta.
2. **Durante la mobilità.** Lo studente inserisce le date effettive e può proporre
   modifiche al Learning Agreement.
3. **Dopo il rientro.** Lo studente carica il Transcript of Records. Il referente
   riconosce gli esami e l'ufficio chiude la pratica.

## Da vedere

- **Video dimostrativo:** [`basi-di-dati-sql/Documentation/VideoDimostrativoWebApp.mp4`](basi-di-dati-sql/Documentation/VideoDimostrativoWebApp.mp4)
- **Screenshot** di ogni ruolo: [`taw-mongodb/documentation/905842/screenshots/`](taw-mongodb/documentation/905842/screenshots/)
- **Relazione TAW** (architettura e API): [`taw-mongodb/documentation/905842/relazione.md`](taw-mongodb/documentation/905842/relazione.md)
- **Relazione Basi di Dati** (schema concettuale e logico, query): [`basi-di-dati-sql/Documentation/relazione.md`](basi-di-dati-sql/Documentation/relazione.md)

## Avvio rapido

Serve Docker. Scegli una versione ed entra nella sua cartella:

```bash
cd taw-mongodb
cp backend/.env.example backend/.env
docker compose up --build
```

```bash
cd basi-di-dati-sql
cp .env.example .env
docker compose up --build
```

Poi apri http://localhost:4200. Al primo avvio vengono caricati dati e account demo
(le credenziali sono nella pagina di login e nel README di ogni versione).

## Autori

Progetto di gruppo, Università Ca' Foscari di Venezia, a.a. 2025/2026:
**Andrea Matteazzi**, **Andrei Stetco**, **Filippo Bortolato**.

Il codice originale è nei repository di Andrea Matteazzi
([overseas-mobility](https://github.com/AndreaDev05/overseas-mobility),
[overseas-mobility-sql](https://github.com/AndreaDev05/overseas-mobility-sql)).

Licenza: GPL-3.0 (vedi [LICENSE](LICENSE)).

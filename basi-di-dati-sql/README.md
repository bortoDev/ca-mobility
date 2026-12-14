# CA-Mobility (versione Basi di Dati)

La stessa applicazione di gestione della **mobilità Overseas** di Ca' Foscari, ma
reingegnerizzata per il corso di **Basi di Dati** con un back-end completamente diverso.

## L'idea

Il progetto ha un "gemello" sviluppato per il corso di *Tecnologie e Applicazioni Web*, dove
il back-end era in TypeScript su MongoDB (NoSQL). Qui l'abbiamo rifatto con:

- un **database relazionale** (SQLite),
- un web server in **Python** basato su **Flask** e **SQLAlchemy**,

riutilizzando **lo stesso front-end Angular** senza modifiche, grazie a un **contratto API
condiviso** (`openapi_ca-mobility.yaml`). Questo ci ha spinti a scrivere codice modulare e
"plug-in" con due back-end diversi, ed è il cuore di questo progetto: passare da NoSQL a SQL
lasciando invariato il front-end.

## Stack tecnologico

| Componente | Tecnologia |
|---|---|
| Front-end | Angular (condiviso con la versione TAW) |
| Back-end | Python + Flask + SQLAlchemy |
| Database | SQLite (relazionale) |
| Contratto API | OpenAPI |
| Infrastruttura | Docker |

## Avvio rapido (Docker)

```bash
docker compose up --build
```

## Documentazione

Nella cartella [`Documentation/`](Documentation/) trovi la relazione con la progettazione
concettuale e logica della base di dati, i diagrammi e le query più significative.

## Crediti

Progetto di gruppo: **Andrea Matteazzi**, Andrei Stetco, Filippo Bortolato — Università Ca' Foscari di Venezia.

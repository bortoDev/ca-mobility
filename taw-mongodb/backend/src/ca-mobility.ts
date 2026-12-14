// dotenv carica il file ".env" e mette le variabili in process.env.
// Il file è opzionale: con docker-compose le variabili arrivano dal blocco
// "environment", quindi un ".env" mancante non deve bloccare l'avvio: blocchiamo
// solo se manca davvero una variabile necessaria.
require("dotenv").config();
if (!process.env.JWT_SECRET) {
  console.log(
    '".env" file loaded but JWT_SECRET=<secret> key-value pair was not found',
  );
  process.exit(-1);
}
if (!process.env.MONGO_URI) {
  console.log(
    '".env" file loaded but MONGO_URI=<uri> key-value pair was not found',
  );
  process.exit(-1);
}

import http = require("http");
import https = require("https");
import colors = require("colors");
colors.enabled = true;

import mongoose = require("mongoose");
import seedDb from "./SeedDb";

// express è il framework con cui creiamo il server HTTP e definiamo gli endpoint
import express = require("express");

// funzione che registra tutte le rotte nell'app express
import { registerRoutes } from "./routes/index";

import cors = require("cors");
import { Server as SocketIOServer } from "socket.io";

// estensione dei tipi di express: aggiungiamo il campo auth alla Request
declare global {
  namespace Express {
    interface User {
      mail: string;
      role: "student" | "academic_coordinator" | "overseas_staff";
      id: string;
    }

    interface Request {
      auth: {
        mail: string;
        role: "student" | "academic_coordinator" | "overseas_staff";
        id: string;
      };
    }
  }
}

// istanza del server socket.io, inizializzata all'avvio
let ios: SocketIOServer | undefined = undefined;

// istanza dell'applicazione express
let app = express();

// cors aggiunge in automatico l'header Access-Control-Allow-Origin alle risposte
app.use(cors());

// parsing del body JSON delle richieste in req.body
app.use(express.json());

// log di base di ogni richiesta che arriva al server
app.use((req, res, next) => {
  console.log("------------------------------------------------".inverse);
  console.log("New request for: " + req.url);
  console.log("Method: " + req.method);
  console.log("Headers: ", req.headers);
  console.log("Body: ", req.body);
  next();
});

// registra tutte le rotte
registerRoutes(app);

// middleware finale per la gestione degli errori
app.use(((err, req, res, next) => {
  // gli errori di express-jwt hanno "status" (401), i nostri hanno "statusCode";
  // tutto il resto è un errore imprevisto -> 500
  const code = err.statusCode || err.status || 500;
  const message = err.errormessage || err.message || "Unexpected error";

  console.log("Request error: ".red + JSON.stringify({ code, message }));
  res
    .status(code)
    .json({ error: true, statusCode: code, errormessage: message });
}) as express.ErrorRequestHandler);

// se nessuna rotta ha gestito la richiesta, rispondiamo 404
app.use((req, res, next) => {
  res
    .status(404)
    .json({ statusCode: 404, error: true, errormessage: "Invalid endpoint" });
});

// avvio: ci connettiamo a MongoDB, facciamo il seed e poi avviamo il server HTTP
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("Connected to MongoDB");
    // popola il database con i dati di test (se non già presenti)
    return seedDb();
  })
  .then(() => {
    let server = http.createServer(app);

    ios = new SocketIOServer(server, {
      cors: {
        origin: [
          "http://localhost:4200",
          "http://localhost:4201",
          "http://localhost:8080",
        ], // origini ammesse: frontend angular, backend e db
      },
    });

    // evento emesso quando un nuovo client si connette a socket.io
    ios.on("connection", function (client) {
      console.log("Socket.io client connected".green);
    });

    // il server ascolta sulla porta 8080 (modificabile con la variabile PORT)
    const port = Number(process.env.PORT) || 8080;
    server.listen(port, () =>
      console.log(("HTTP Server started on port " + port).green),
    );
  })
  .catch((err) => {
    console.log("Error Occurred during initialization".red, err);
  });

FROM node:22-bookworm-slim

EXPOSE 8080

WORKDIR /app

# solo se cambiano le dipendenze, non a ogni modifica del codice.
# npm ci installa ESATTAMENTE le versioni bloccate in package-lock.json (build riproducibile),
# evitando che "npm install" risolva versioni più recenti dei @types che rompono la compilazione.
COPY package*.json /app/
RUN npm ci --include=dev

COPY . /app


RUN npm run compile
CMD ["node", "dist/ca-mobility.js"]
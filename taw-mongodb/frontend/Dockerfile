# container for the frontend of the application, which is an angular app
FROM node:22-bookworm-slim

EXPOSE 4200

WORKDIR /app
COPY app-frontend /app
RUN npm install -g @angular/cli@19
RUN npm install

# Avvia il sito. --host 0.0.0.0 e' obbligatorio per raggiungerlo dall'host.
CMD ["npx", "ng", "serve", "--host", "0.0.0.0", "--port", "4200"]
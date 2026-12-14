FROM python:3.12-slim

WORKDIR /app
 
# Variabili d'ambiente consigliate per Python in container
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
 
WORKDIR /app
 
# Installa le dipendenze (prima del COPY per sfruttare la cache di Docker)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
 
# Copia il resto del codice sorgente
COPY . .

EXPOSE 8080

CMD ["python", "src/ca-mobility.py"]
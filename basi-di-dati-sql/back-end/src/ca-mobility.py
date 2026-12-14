import os
from flask import Flask, jsonify
from flask_cors import CORS
from models import db
from models.dbTriggers import create_triggers
from routes import register_blueprints
from flask_jwt_extended import JWTManager
from seedDb import seed_db
from dotenv import load_dotenv
load_dotenv()


def create_app():
    app = Flask(__name__)

    # parametro per evitare problemi di routing con o senza slash finale (es. /api/users vs /api/users/)
    app.url_map.strict_slashes = False

    # configurazione JWT: secret key e durata dei token (3 ore, come da contratto OpenAPI)
    app.config["JWT_SECRET_KEY"] = os.environ.get("JWT_SECRET_KEY", "jwt-secret-change-in-prod")
    app.config["JWT_ACCESS_TOKEN_EXPIRES"] = 60 * 60 * 3  # 3 ore

    # configurazione database
    # Default coerente con UPLOAD_FOLDER: <back-end>/db/overseas.db, cosi' l'avvio in
    # locale funziona senza variabili d'ambiente. In Docker DATABASE_URL viene
    # sovrascritto (docker-compose -> /app/db/overseas.db sul volume).
    default_db = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "db", "overseas.db"))
    app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get("DATABASE_URL", f"sqlite:///{default_db}")
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    # configurazione cartelle uploads
    default_upload = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "db", "uploads"))
    app.config["UPLOAD_FOLDER"] = os.environ.get("UPLOAD_FOLDER", default_upload)
    os.makedirs(os.path.join(app.config["UPLOAD_FOLDER"], "learning_agreements"), exist_ok=True)
    os.makedirs(os.path.join(app.config["UPLOAD_FOLDER"], "transcripts"), exist_ok=True)

    # configurazione parametri di Upload: solo PDF, max 10 MB (come da contratto OpenAPI) -------------
    app.config["ALLOWED_EXTENSIONS"] = {"pdf"}
    app.config["MAX_CONTENT_LENGTH"] = 10 * 1024 * 1024  # 10 MB

    # inizializzazione estensioni: database, JWT, CORS -----------------------------------------------
    db.init_app(app)
    jwt = JWTManager(app)

    # Errori di autenticazione nel formato standard del contratto OpenAPI: 401 Unauthorized + JSON con chiavi "error" (booleano) ed "errormessage" (stringa)
    @jwt.unauthorized_loader
    def _missing_token(reason):
        return jsonify(error=True, errormessage="Token JWT mancante o non valido"), 401

    @jwt.invalid_token_loader
    def _invalid_token(reason):
        return jsonify(error=True, errormessage="Token JWT non valido"), 401

    @jwt.expired_token_loader
    def _expired_token(jwt_header, jwt_payload):
        return jsonify(error=True, errormessage="Token JWT scaduto"), 401

    @jwt.revoked_token_loader
    def _revoked_token(jwt_header, jwt_payload):
        return jsonify(error=True, errormessage="Token JWT revocato"), 401

    @jwt.needs_fresh_token_loader
    def _needs_fresh_token(jwt_header, jwt_payload):
        return jsonify(error=True, errormessage="E' richiesto un token JWT fresco"), 401

    # Errori HTTP fuori dalle route nello stesso envelope JSON del contratto OpenAPI
    @app.errorhandler(404)
    def _not_found(e):
        return jsonify(error=True, errormessage="Risorsa non trovata"), 404

    @app.errorhandler(405)
    def _method_not_allowed(e):
        return jsonify(error=True, errormessage="Metodo non consentito"), 405

    @app.errorhandler(413)
    def _payload_too_large(e):
        return jsonify(error=True, errormessage="File troppo grande (max 10 MB)"), 413

    @app.errorhandler(500)
    def _internal_error(e):
        return jsonify(error=True, errormessage="Errore interno del server"), 500

    # CORS: il frontend Angular gira su un'altra origine
    CORS(app, resources={r"/api/*": {"origins": "*"}}, supports_credentials=True)

    # creazione tabelle, triggers e dati di test (se non esistono già) ------------------------------------------------
    with app.app_context():
        db.create_all()
        
        create_triggers(db)

        seed_db()
        
        register_blueprints(app)

    return app

# entry point dell'applicazione: crea l'app e la avvia sulla porta 8080
app = create_app()
if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8080, debug=True)
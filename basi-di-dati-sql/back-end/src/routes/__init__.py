"""
Package delle route Flask.

Ogni modulo espone un Blueprint; register_blueprints() li monta tutti
sull'app con il prefisso corretto.

Blueprint disponibili:
    auth_bp         →  /api/auth
    user_bp         →  /api/users
    application_bp  →  /api/applications
    la_bp           →  /api/applications/<int:id>/learning_agreement
    exam_bp         →  /api/applications/<int:id>/exams
    transcript_bp   →  /api/applications/<int:id>/transcript
    institution_bp  →  /api/institutions
"""

from routes.auth                import auth_bp
from routes.user                import user_bp
from routes.application         import application_bp
from routes.learning_agreement  import la_bp
from routes.exams               import exam_bp
from routes.transcript          import transcript_bp
from routes.institutions        import institution_bp


def register_blueprints(app):
    app.register_blueprint(auth_bp,         url_prefix="/api/")
    app.register_blueprint(user_bp,         url_prefix="/api/users")
    app.register_blueprint(application_bp,  url_prefix="/api/applications")
    # IMPORTANTE: il nome della variabile nel prefisso DEVE combaciare con il
    # parametro delle view (def get_learning_agreement(id), def add_exam(id), ...).
    # Con <int:app_id> Flask passava app_id=... alle view dichiarate con `id`,
    # causando un TypeError (HTTP 500) su ogni rotta annidata.
    app.register_blueprint(la_bp,           url_prefix="/api/applications/<int:id>/learning_agreement")
    app.register_blueprint(exam_bp,         url_prefix="/api/applications/<int:id>/exams")
    app.register_blueprint(transcript_bp,   url_prefix="/api/applications/<int:id>/transcript")
    app.register_blueprint(institution_bp,  url_prefix="/api/institutions")
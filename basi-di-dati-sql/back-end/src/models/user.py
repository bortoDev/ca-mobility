"""
Modello Utente.

Ruoli: studente | docente_referente | ufficio_overseas
- matricola obbligatoria solo per studenti
- dipartimento obbligatorio solo per docenti referenti

"""

from sqlalchemy import CheckConstraint, Index
from models import db

RUOLI_VALIDI = ("studente", "docente_referente", "ufficio_overseas")


class User(db.Model):
    __tablename__ = "utente"

    id            = db.Column(db.Integer, primary_key=True)
    nome          = db.Column(db.String(100), nullable=False)
    cognome       = db.Column(db.String(100), nullable=False)
    email         = db.Column(db.String(255), nullable=False, unique=True)
    password_hash = db.Column(db.String(255), nullable=False)
    salt          = db.Column(db.String(255), nullable=False)
    ruolo         = db.Column(db.Enum(*RUOLI_VALIDI, name="ruolo_utente", create_constraint=True), nullable=False)
    matricola     = db.Column(db.String(20),  nullable=True)   # solo studenti
    dipartimento  = db.Column(db.String(100), nullable=True)   # solo docenti

    __table_args__ = (
        # check_ruolo_valido RIMOSSO: il dominio e' garantito dal tipo Enum ruolo_utente.
        CheckConstraint(
            "email LIKE '%@%'",
            name="check_email_format",
        ),
        CheckConstraint(
            "(ruolo = 'studente' AND matricola IS NOT NULL) OR "
            "(ruolo != 'studente' AND matricola IS NULL)",
            name="check_matricola",
        ),
        CheckConstraint(
            "(ruolo = 'docente_referente' AND dipartimento IS NOT NULL) OR "
            "(ruolo != 'docente_referente' AND dipartimento IS NULL)",
            name="check_docente",
        ),
        Index("ix_utente_ruolo", "ruolo"),
    )

    # Relazioni
    pratiche_come_studente = db.relationship(
        "Application",
        foreign_keys="Application.id_utente",
        back_populates="studente",
        lazy="dynamic",
    )
    pratiche_come_docente = db.relationship(
        "Application",
        foreign_keys="Application.id_docente",
        back_populates="docente",
        lazy="dynamic",
    )

    def validate(self):
        if self.ruolo not in RUOLI_VALIDI:
            raise ValueError(f"Ruolo non valido: {self.ruolo!r}")
        if self.ruolo == "studente" and not self.matricola:
            raise ValueError("La matricola è obbligatoria per gli studenti.")
        if self.ruolo != "studente" and self.matricola is not None:
            raise ValueError("La matricola deve essere NULL per i non-studenti.")
        if self.ruolo == "docente_referente" and not self.dipartimento:
            raise ValueError("Il dipartimento è obbligatorio per i docenti referenti.")
        if self.ruolo != "docente_referente" and self.dipartimento is not None:
            raise ValueError("Il dipartimento deve essere NULL per i non-docenti.")

    @property
    def nome_completo(self):
        return f"{self.nome} {self.cognome}"

    def __repr__(self):
        return f"<User id={self.id} email={self.email!r} ruolo={self.ruolo!r}>"
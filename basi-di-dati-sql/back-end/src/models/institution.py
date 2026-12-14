"""
    Modello Istituto Partner.

Lista degli istituti extra-europei partner, gestita dall'ufficio Overseas.

"""

from sqlalchemy import Index
from models import db


class Institution(db.Model):
    __tablename__ = "istituto_partner"

    id    = db.Column(db.Integer, primary_key=True)
    nome  = db.Column(db.String(255), nullable=False)
    paese = db.Column(db.String(100), nullable=False)
    citta = db.Column(db.String(100), nullable=False)
    sito_web = db.Column(db.String(255), nullable=True)

    __table_args__ = (
        # Ricerca istituti per paese: GET /api/institutions?country=XXX
        Index("ix_istituto_paese", "paese"),
    )

    pratiche = db.relationship(
        "Application",
        back_populates="istituto",
        lazy="dynamic",
    )

    def __repr__(self):
        return f"<Institution id={self.id} nome={self.nome!r} paese={self.paese!r}>"
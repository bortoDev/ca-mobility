"""
Modello Transcript of Records.

Documento rilasciato dall'istituto ospitante al termine della mobilità.
Relazione 1:1 con la pratica, garantita dall'UNIQUE su id_pratica.

"""

import datetime
from models import db


class Transcript(db.Model):
    __tablename__ = "transcript_of_records"

    id         = db.Column(db.Integer, primary_key=True)
    id_pratica = db.Column(
        db.Integer,
        db.ForeignKey("pratica_mobilita.id", ondelete="CASCADE", onupdate="CASCADE"),
        nullable=False,
        unique=True,    # garantisce relazione 1:1
    )
    file_path        = db.Column(db.String(500), nullable=False)
    file_name        = db.Column(db.String(255), nullable=True)
    data_caricamento = db.Column(
        db.Date,
        nullable=False,
        default=datetime.date.today,
    )

    # Relazioni
    pratica = db.relationship(
        "Application", back_populates="transcript"
    )

    def __repr__(self):
        return (
            f"<Transcript id={self.id} pratica={self.id_pratica} "
            f"caricato={self.data_caricamento}>"
        )
"""
Modello Mapping Esami.

Collega ogni esame estero con il corrispettivo esame Ca' Foscari
all'interno di un Learning Agreement.

"""

from sqlalchemy import CheckConstraint, Index
from models import db


ESITI_VALIDI = ("approvato", "rifiutato", "in_attesa")


class Exam(db.Model):
    __tablename__ = "mapping_esami"

    id    = db.Column(db.Integer, primary_key=True)
    id_la = db.Column(
        db.Integer,
        db.ForeignKey("learning_agreement.id", ondelete="CASCADE", onupdate="CASCADE"),
        nullable=False,
    )

    # Esame estero
    codice_estero     = db.Column(db.String(50),  nullable=False)
    titolo_estero     = db.Column(db.String(255), nullable=False)
    crediti_estero    = db.Column(db.Integer,     nullable=False)

    # Esame Ca' Foscari
    codice_cafoscari  = db.Column(db.String(50),  nullable=False)
    titolo_cafoscari  = db.Column(db.String(255), nullable=False)
    crediti_cafoscari = db.Column(db.Integer,     nullable=False)

    # Risultato (compilato dopo il rientro)
    voto_ottenuto                 = db.Column(db.Integer,     nullable=True)
    data_superamento              = db.Column(db.Date,        nullable=True)
    esito_riconoscimento          = db.Column(
        db.Enum(*ESITI_VALIDI, name="esito_valutazione", create_constraint=True), nullable=False, default="in_attesa"
    )
    nota_riconoscimento           = db.Column(db.String(500), nullable=True)
    data_decisione_riconoscimento = db.Column(db.Date,        nullable=True)
    # docente referente che ha deciso il riconoscimento (audit). FK verso utente.
    valutato_da                   = db.Column(
        db.Integer, db.ForeignKey("utente.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True
    )

    __table_args__ = (
        CheckConstraint("crediti_estero > 0",    name="check_crediti_estero_pos"),
        CheckConstraint("crediti_cafoscari > 0", name="check_crediti_cafoscari_pos"),
        # check_esito_valido RIMOSSO: il dominio e' garantito dal tipo Enum esito_valutazione.
        CheckConstraint(
            "(voto_ottenuto IS NULL AND data_superamento IS NULL) OR "
            "(voto_ottenuto IS NOT NULL AND data_superamento IS NOT NULL)",
            name="check_coerenza_risultato",
        ),
        # NB: il vincolo "approvato => voto presente" e' stato RIMOSSO per allinearsi
        # al flusso a due fasi del backend TS: il docente approva il MAPPING esame
        # PRIMA della partenza (senza voto) e poi il RICONOSCIMENTO finale dopo il
        # rientro (con voto). Il requisito "voto presente per il riconoscimento finale"
        # e' ora applicato a livello di route (solo nella fase under_exam_recognition).
        CheckConstraint(
            "voto_ottenuto IS NULL OR (voto_ottenuto BETWEEN 18 AND 31)",
            name="check_range_voto",
        ),
        Index("ix_esame_la", "id_la"),
        # Riconoscimento esami / verifica chiusura: filtri per esito
        Index("ix_esame_esito", "esito_riconoscimento"),
    )

    # Relazioni
    learning_agreement = db.relationship(
        "LearningAgreement", back_populates="esami"
    )

    def validate(self):
        if self.crediti_estero <= 0:
            raise ValueError("I crediti esteri devono essere > 0.")
        if self.crediti_cafoscari <= 0:
            raise ValueError("I crediti Ca' Foscari devono essere > 0.")
        if self.esito_riconoscimento not in ESITI_VALIDI:
            raise ValueError(f"Esito non valido: {self.esito_riconoscimento!r}")
        if (self.voto_ottenuto is None) != (self.data_superamento is None):
            raise ValueError("Voto e data superamento devono essere entrambi presenti o assenti.")
        # NB: nel flusso a due fasi l'approvazione del MAPPING (pre-partenza) non ha voto;
        # il voto e' richiesto solo per il riconoscimento finale, controllato nella route.
        if self.voto_ottenuto is not None and not (18 <= self.voto_ottenuto <= 31):
            raise ValueError("Il voto deve essere compreso tra 18 e 31.")

    @property
    def lode(self):
        """True se il voto è 31 (convenzione per 30 e lode)."""
        return self.voto_ottenuto == 31

    def __repr__(self):
        return (
            f"<Exam id={self.id} {self.codice_estero!r} → {self.codice_cafoscari!r} "
            f"esito={self.esito_riconoscimento!r}>"
        )
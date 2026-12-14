"""
Modello Pratica di Mobilita'.

Ciclo di vita:
  creata → in_attesa_approvazione_la → pre_partenza_completata
  → mobilita_in_corso → in_riconoscimento_esami → chiusa
  (in qualsiasi momento ammesso: → annullata)

"""

from sqlalchemy import CheckConstraint, Index
from models import db

# stati della pratica
STATI_VALIDI = (
    "creata",
    "in_attesa_approvazione_la",
    "pre_partenza_completata",
    "mobilita_in_corso",
    "in_riconoscimento_esami",
    "chiusa",
    "annullata",
)
# periodi di mobilità previsti
PERIODI_VALIDI = ("primo_semestre", "secondo_semestre", "anno_intero")


class Application(db.Model):
    __tablename__ = "pratica_mobilita"

    id                      = db.Column(db.Integer, primary_key=True)
    id_utente               = db.Column(
        db.Integer, db.ForeignKey("utente.id", onupdate="CASCADE"), nullable=False
    )
    id_docente              = db.Column(
        db.Integer, db.ForeignKey("utente.id", onupdate="CASCADE"), nullable=False
    )
    id_istituto             = db.Column(
        db.Integer, db.ForeignKey("istituto_partner.id", onupdate="CASCADE"), nullable=False
    )
    anno_accademico         = db.Column(db.String(9), nullable=False)
    periodo_previsto        = db.Column(
        db.Enum(*PERIODI_VALIDI, name="periodo_mobilita", create_constraint=True), nullable=False
    )
    stato                   = db.Column(
        db.Enum(*STATI_VALIDI, name="stato_pratica", create_constraint=True), nullable=False, default="creata"
    )
    data_arrivo_effettiva   = db.Column(db.Date, nullable=True)
    data_partenza_effettiva = db.Column(db.Date, nullable=True)
    # Colonne di audit: chi/quando ha eseguito le transizioni di stato gestite
    # dall'ufficio Overseas / studente. Sono FK verso utente (ON DELETE SET NULL:
    # se l'utente venisse rimosso si perde solo il riferimento, non lo storico).
    pre_partenza_completata_da = db.Column(
        db.Integer, db.ForeignKey("utente.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True
    )   # id utente che ha completato la pre-partenza
    pre_partenza_completata_at = db.Column(db.Date, nullable=True)   # data completamento pre-partenza
    chiusa_da = db.Column(
        db.Integer, db.ForeignKey("utente.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True
    )   # id utente che ha chiuso la pratica
    chiusa_at = db.Column(db.Date, nullable=True)   # data chiusura
    cancellazione_da = db.Column(
        db.Integer, db.ForeignKey("utente.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True
    )   # id utente che ha annullato la pratica
    cancellazione_at = db.Column(db.Date, nullable=True)   # data annullamento
    cancellazione_motivazione = db.Column(db.String(1000), nullable=True)   # motivazione annullamento

    __table_args__ = (
        # check_stato_valido e check_periodo_valido RIMOSSI: il dominio e'
        # garantito dai tipi Enum stato_pratica / periodo_mobilita.
        CheckConstraint(
            "id_utente != id_docente",
            name="check_studente_diverso_docente",
        ),
        CheckConstraint(
            "LENGTH(anno_accademico) = 9 AND SUBSTR(anno_accademico,5,1) = '/'",
            name="check_formato_anno",
        ),
        CheckConstraint(
            "data_arrivo_effettiva IS NULL OR "
            "data_partenza_effettiva IS NULL OR "
            "data_arrivo_effettiva <= data_partenza_effettiva",
            name="check_date_mobilita",
        ),
        CheckConstraint(
            # 'annullata' richiede date NULL (cancel_application le azzera).
            "(stato IN ('creata','in_attesa_approvazione_la','pre_partenza_completata','annullata') "
            " AND data_arrivo_effettiva IS NULL) OR "
            "(stato IN ('mobilita_in_corso','in_riconoscimento_esami') "
            " AND data_arrivo_effettiva IS NOT NULL) OR "
            "(stato = 'chiusa' "
            " AND data_arrivo_effettiva IS NOT NULL "
            " AND data_partenza_effettiva IS NOT NULL)",
            name="check_coerenza_fasi_date",
        ),
        Index("ix_pratica_stato",    "stato"),
        Index("ix_pratica_docente",  "id_docente"),
        Index("ix_pratica_studente", "id_utente"),
        Index("ix_pratica_anno",     "anno_accademico"),
    )

    # Relazioni
    studente = db.relationship(
        "User", foreign_keys=[id_utente], back_populates="pratiche_come_studente"
    )
    docente = db.relationship(
        "User", foreign_keys=[id_docente], back_populates="pratiche_come_docente"
    )
    istituto = db.relationship(
        "Institution", back_populates="pratiche"
    )
    learning_agreements = db.relationship(
        "LearningAgreement",
        back_populates="pratica",
        lazy="dynamic",
        cascade="all, delete-orphan",
    )
    transcript = db.relationship(
        "Transcript",
        back_populates="pratica",
        uselist=False,
        cascade="all, delete-orphan",
    )

    def validate(self):
        if self.stato not in STATI_VALIDI:
            raise ValueError(f"Stato non valido: {self.stato!r}")
        if self.periodo_previsto not in PERIODI_VALIDI:
            raise ValueError(f"Periodo non valido: {self.periodo_previsto!r}")
        if self.id_utente == self.id_docente:
            raise ValueError("Lo studente non può essere anche il docente referente.")
        if len(self.anno_accademico) != 9 or self.anno_accademico[4] != "/":
            raise ValueError("Formato anno accademico non valido (es. '2025/2026').")
        if (self.data_arrivo_effettiva and self.data_partenza_effettiva and
                self.data_arrivo_effettiva > self.data_partenza_effettiva):
            raise ValueError("La data di arrivo non può essere successiva alla partenza.")

    @property
    def la_corrente(self):
        """Restituisce il Learning Agreement con la versione più alta."""
        from models.learning_agreement import LearningAgreement
        return (
            self.learning_agreements
            .order_by(LearningAgreement.versione.desc())
            .first()
        )

    def __repr__(self):
        return (
            f"<Application id={self.id} studente={self.id_utente} stato={self.stato!r}>"
        )
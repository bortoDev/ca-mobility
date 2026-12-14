"""
Modello Learning Agreement.

Ogni modifica al LA genera un nuovo record con versione incrementata.
La versione corrente è quella con il numero più alto per la pratica.

Ciclo di vita del documento (tipo Enum stato_la):
  bozza → in_attesa → approvato | rifiutato

  - 'bozza'     : lo studente ha iniziato a comporre il piano (mapping esami)
                  ma NON ha ancora caricato il PDF firmato. file_path è NULL.
                  È l'unico stato in cui i mapping sono ancora liberamente
                  editabili prima dell'upload.
  - 'in_attesa' : il PDF è stato caricato e la versione è in attesa di
                  valutazione del docente referente.
  - 'approvato' / 'rifiutato' : esito della valutazione.

"""

import datetime
from sqlalchemy import CheckConstraint, Index
from models import db


STATI_LA_VALIDI = ("bozza", "in_attesa", "approvato", "rifiutato")


class LearningAgreement(db.Model):
    __tablename__ = "learning_agreement"

    id         = db.Column(db.Integer, primary_key=True)
    id_pratica = db.Column(
        db.Integer,
        db.ForeignKey("pratica_mobilita.id", ondelete="CASCADE", onupdate="CASCADE"),
        nullable=False,
    )
    versione             = db.Column(db.Integer,      nullable=False, default=1)
    # NULL finché la versione è in 'bozza' (nessun PDF caricato).
    file_path            = db.Column(db.String(500),  nullable=True)
    file_name            = db.Column(db.String(255),  nullable=True)   # nome originale del file
    data_caricamento     = db.Column(db.Date,         nullable=True,   # data upload studente
                                     default=datetime.date.today)
    descrizione_modifica = db.Column(db.String(1000), nullable=True)   # solo versioni v2+
    stato                = db.Column(
        db.Enum(*STATI_LA_VALIDI, name="stato_la", create_constraint=True), nullable=False, default="in_attesa"
    )
    data_decisione       = db.Column(db.Date,         nullable=True)
    motivazione_rifiuto  = db.Column(db.String(1000), nullable=True)
    proposto_da            = db.Column(
        db.Integer, db.ForeignKey("utente.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True
    )   # id studente che ha proposto la modifica (solo versioni v2+)
    revisionato_da          = db.Column(
        db.Integer, db.ForeignKey("utente.id", ondelete="SET NULL", onupdate="CASCADE"), nullable=True
    )   # id docente che ha valutato (approvato/rifiutato) la modifica

    __table_args__ = (
        db.UniqueConstraint("id_pratica", "versione", name="uq_la_pratica_versione"),
        CheckConstraint("versione > 0", name="check_versione_positiva"),
        # check_stato_la_valido RIMOSSO: il dominio e' garantito dal tipo Enum stato_la.
        CheckConstraint(
            "(stato = 'rifiutato' AND motivazione_rifiuto IS NOT NULL) OR "
            "(stato != 'rifiutato' AND motivazione_rifiuto IS NULL)",
            name="check_motivazione_rifiuto",
        ),
        CheckConstraint(
            "(stato IN ('in_attesa','bozza') AND data_decisione IS NULL) OR "
            "(stato NOT IN ('in_attesa','bozza') AND data_decisione IS NOT NULL)",
            name="check_data_decisione",
        ),
        # Una versione che ha lasciato lo stato di bozza DEVE avere il PDF allegato:
        # non si può sottoporre a valutazione (o approvare/rifiutare) un LA senza documento.
        CheckConstraint(
            "stato = 'bozza' OR file_path IS NOT NULL",
            name="check_file_se_non_bozza",
        ),

        Index("ix_la_pratica_stato_versione", "id_pratica", "stato", "versione"),
        Index("ix_la_stato", "stato"),
    )

    # Relazioni
    pratica = db.relationship(
        "Application", back_populates="learning_agreements"
    )
    esami = db.relationship(
        "Exam",
        back_populates="learning_agreement",
        lazy="dynamic",
        cascade="all, delete-orphan",
    )

    def validate(self):
        if self.stato not in STATI_LA_VALIDI:
            raise ValueError(f"Stato LA non valido: {self.stato!r}")
        if self.stato == "rifiutato" and not self.motivazione_rifiuto:
            raise ValueError("La motivazione è obbligatoria quando il LA è rifiutato.")
        if self.stato != "rifiutato" and self.motivazione_rifiuto is not None:
            raise ValueError("La motivazione deve essere NULL se lo stato non è 'rifiutato'.")
        if self.stato in ("in_attesa", "bozza") and self.data_decisione is not None:
            raise ValueError("La data decisione deve essere NULL negli stati 'bozza'/'in_attesa'.")
        if self.stato not in ("in_attesa", "bozza") and self.data_decisione is None:
            raise ValueError("La data decisione è obbligatoria quando lo stato è approvato/rifiutato.")
        if self.stato != "bozza" and not self.file_path:
            raise ValueError("Un LA non in bozza deve avere il file PDF allegato.")

    def __repr__(self):
        return (
            f"<LearningAgreement id={self.id} pratica={self.id_pratica} "
            f"v{self.versione} stato={self.stato!r}>"
        )
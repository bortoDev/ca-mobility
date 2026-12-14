"""
Genera i diagrammi della base di dati per la relazione, seguendo la notazione
usata a lezione (Modulo 1):

  - schema_concettuale.png : schema concettuale "ad oggetti" (classi come
        rettangoli, associazioni come linee con nome; punta singola = "verso uno",
        punta doppia = "verso molti", trattino = partecipazione obbligatoria).
  - schema_logico.png      : schema logico relazionale (ogni relazione e' un box
        con intestazione + attributi tipati; <<PK>> chiave primaria,
        <<FK(R)>> chiave esterna verso R; le frecce seguono le chiavi esterne).

Uso:  python make_diagrams.py   (richiede matplotlib)
"""
import os
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, Rectangle, Polygon, Circle

OUT = os.path.join(os.path.dirname(__file__), "img")
os.makedirs(OUT, exist_ok=True)

INK    = "#1a1a1a"
BLUEHD = "#cfe0f2"   # intestazione box (azzurro tenue, come nelle slide)
YELLOW = "#fdf3cf"   # corpo box relazionale (giallo tenue, come nelle slide)
BORDER = "#222222"
AMARANTO = "#A80030"


# ============================================================ SCHEMA CONCETTUALE
def _classbox(ax, cx, cy, w, h, name, sub=None):
    """Classe: rettangolo bianco con leggera ombra e nome in grassetto."""
    ax.add_patch(Rectangle((cx - w/2 + 0.06, cy - h/2 - 0.06), w, h,
                 facecolor="#bbbbbb", edgecolor="none", zorder=2))   # ombra
    ax.add_patch(Rectangle((cx - w/2, cy - h/2), w, h,
                 facecolor="white", edgecolor=BORDER, linewidth=1.6, zorder=3))
    ax.text(cx, cy, name, ha="center", va="center", fontsize=10.5,
            fontweight="bold", color=INK, zorder=4)
    if sub:
        ax.text(cx, cy - h/2 - 0.32, sub, ha="center", va="center",
                fontsize=7.0, color="#555555", style="italic", zorder=4)


def _arrowhead(ax, P, u, double=False, size=0.30):
    """Punta di freccia (una o due chevron) nel punto P, entrante in direzione u."""
    u = u / np.linalg.norm(u)
    perp = np.array([-u[1], u[0]])
    n = 2 if double else 1
    for k in range(n):
        tip = P - u * (size * 0.85 * k)
        back = tip - u * size
        for s in (1, -1):
            a = back + perp * size * 0.62 * s
            ax.plot([a[0], tip[0]], [a[1], tip[1]], color=INK, lw=1.5, zorder=5,
                    solid_capstyle="round")


def _tick(ax, T, u, size=0.20):
    """Trattino perpendicolare alla linea = partecipazione obbligatoria (min 1)."""
    u = u / np.linalg.norm(u)
    perp = np.array([-u[1], u[0]])
    a = T + perp * size
    b = T - perp * size
    ax.plot([a[0], b[0]], [a[1], b[1]], color=INK, lw=1.5, zorder=5)


def _assoc(ax, p1, p2, name, many1=False, many2=True, mand1=False, mand2=True,
           name_off=(0, 0.28)):
    """Associazione: linea p1-p2 con nome in grassetto e marcatori alle estremita'.
    manyX=True -> punta doppia (verso molti) sul lato X; mandX=True -> trattino."""
    p1 = np.array(p1, float); p2 = np.array(p2, float)
    ax.plot([p1[0], p2[0]], [p1[1], p2[1]], color=INK, lw=1.4, zorder=3)
    u = (p2 - p1); u = u / np.linalg.norm(u)
    _arrowhead(ax, p1, -u, double=many1)
    _arrowhead(ax, p2,  u, double=many2)
    if mand1:
        _tick(ax, p1 + u * 0.55, u)
    if mand2:
        _tick(ax, p2 - u * 0.55, u)
    mid = (p1 + p2) / 2
    ax.text(mid[0] + name_off[0], mid[1] + name_off[1], name, ha="center",
            va="center", fontsize=9, fontweight="bold", color=AMARANTO, zorder=6,
            bbox=dict(boxstyle="round,pad=0.12", fc="white", ec="none", alpha=0.95))


def _generalization(ax, sup_bottom, sub_tops, drop=0.95):
    """Generalizzazione (is-a) nella notazione del Modulo 1: triangolo VUOTO
    rivolto verso la superclasse, pallino pieno e ramificazione verso le
    sottoclassi (come negli esempi della prof.)."""
    sx, sy = sup_bottom
    th, tw = 0.42, 0.52
    # triangolo vuoto col vertice (in alto) che "punta" alla superclasse
    ax.add_patch(Polygon([(sx, sy), (sx - tw/2, sy - th), (sx + tw/2, sy - th)],
                 closed=True, facecolor="white", edgecolor=INK, linewidth=1.5, zorder=5))
    by = sy - drop                                   # quota della barra + pallino
    ax.plot([sx, sx], [sy - th, by], color=INK, lw=1.5, zorder=4)
    xs = [p[0] for p in sub_tops] + [sx]
    ax.plot([min(xs), max(xs)], [by, by], color=INK, lw=1.5, zorder=4)   # barra orizzontale
    for tx, ty in sub_tops:
        ax.plot([tx, tx], [by, ty], color=INK, lw=1.5, zorder=4)
    ax.add_patch(Circle((sx, by), 0.14, facecolor=INK, edgecolor=INK, zorder=6))  # pallino pieno


def schema_concettuale():
    # Schema concettuale AD OGGETTI nella notazione del Modulo 1 (slide della prof.):
    #   - classi = riquadro con intestazione (nome) + attributi tipati, chiave <<K>>;
    #     attributi enumerati con la notazione a tipo enumerazione (Val1; Val2; ...);
    #     NON compaiono le chiavi esterne: i legami sono resi dalle associazioni;
    #   - generalizzazione (is-a): triangolo vuoto + pallino verso la superclasse;
    #   - associazioni = linea con nome; punta SINGOLA = "verso uno" (max 1),
    #     punta DOPPIA = "verso molti" (max N), trattino = partecipazione totale (min 1).
    fig, ax = plt.subplots(figsize=(17.0, 13.6))
    fig.patch.set_facecolor("#f5f5f5"); ax.set_facecolor("#f5f5f5")
    ax.set_xlim(0, 30); ax.set_ylim(0, 25.6); ax.axis("off")

    # --- Gerarchia Utente: superclasse + 3 sottoclassi (Studente / Coordinatore / Staff) ---
    utente = _plainbox(ax, 8.5, 24.6, 7.6, "Utente", [
        "nome          : string",
        "cognome       : string",
        "email         : string  <<K>>",
        "password_hash : string",
        "salt          : string",
    ])
    studente = _plainbox(ax, 2.7, 20.0, 5.2, "Studente", [
        "matricola : string",
    ])
    coordinatore = _plainbox(ax, 9.0, 20.0, 6.6, "Coordinatore", [
        "dipartimento : string",
    ])
    staff = _plainbox(ax, 16.8, 20.0, 4.6, "Staff", [])

    _generalization(ax, (utente["x"] + utente["w"]/2, utente["bottom"]),
                    [(studente["x"] + studente["w"]/2, studente["ytop"]),
                     (coordinatore["x"] + coordinatore["w"]/2, coordinatore["ytop"]),
                     (staff["x"] + staff["w"]/2, staff["ytop"])])
    ax.text(utente["x"] + utente["w"]/2 + 0.45, utente["bottom"] - 0.55, "(ruolo)",
            fontsize=7.4, style="italic", color="#666666", ha="left", va="center")

    # --- Resto dello schema ---
    pratica = _plainbox(ax, 8.0, 17.6, 8.8, "PraticaMobilita", [
        "anno_accademico  : string",
        "periodo_previsto (primo_semestre;",
        "       secondo_semestre; anno_intero)",
        "stato (creata; in_attesa_approvazione_la;",
        "       pre_partenza_completata;",
        "       mobilita_in_corso;",
        "       in_riconoscimento_esami;",
        "       chiusa; annullata)",
        "data_arrivo_effettiva   : date",
        "data_partenza_effettiva : date",
    ])
    istituto = _plainbox(ax, 19.6, 17.4, 5.8, "IstitutoPartner", [
        "nome     : string",
        "paese    : string",
        "citta    : string",
        "sito_web : string",
    ])
    la = _plainbox(ax, 8.0, 12.2, 8.8, "LearningAgreement", [
        "versione   : int",
        "file_path  : string",
        "file_name  : string",
        "data_caricamento     : date",
        "descrizione_modifica : string",
        "stato (bozza; in_attesa;",
        "       approvato; rifiutato)",
        "data_decisione      : date",
        "motivazione_rifiuto : string",
    ])
    tor = _plainbox(ax, 19.6, 11.6, 5.8, "TranscriptOfRecords", [
        "file_path : string",
        "file_name : string",
        "data_caricamento : date",
    ])
    mapping = _plainbox(ax, 7.5, 7.0, 9.4, "MappingEsami", [
        "codice_estero  : string",
        "titolo_estero  : string",
        "crediti_estero : int",
        "codice_cafoscari  : string",
        "titolo_cafoscari  : string",
        "crediti_cafoscari : int",
        "voto_ottenuto    : int",
        "data_superamento : date",
        "esito_riconoscimento (approvato;",
        "       rifiutato; in_attesa)",
        "nota_riconoscimento : string",
        "data_decisione_riconoscimento : date",
    ])

    p_cx = pratica["x"] + pratica["w"]/2
    # Presenta: lo Studente presenta molte pratiche (verso molti su Pratica, totale).
    _assoc(ax, (studente["x"] + studente["w"]/2, studente["bottom"]),
           (pratica["x"], pratica["ytop"] - 0.9), "Presenta",
           many1=False, many2=True, mand1=False, mand2=True, name_off=(-0.5, 0.3))
    # Referente: il Coordinatore è referente di molte pratiche (verso molti, totale).
    _assoc(ax, (coordinatore["x"] + coordinatore["w"]/2, coordinatore["bottom"]),
           (p_cx - 1.2, pratica["ytop"]), "Referente",
           many1=False, many2=True, mand1=False, mand2=True, name_off=(0.55, 0.28))
    # Ospita: un istituto ospita molte pratiche (verso molti su Pratica, totale).
    _assoc(ax, (pratica["x"] + pratica["w"], pratica["ytop"] - 1.0),
           (istituto["x"], istituto["ytop"] - 1.0), "Ospita",
           many1=True, many2=False, mand1=True, mand2=False, name_off=(0, 0.32))
    # HaVersioni: una pratica ha molte versioni di LA (verso molti su LA, totale).
    _assoc(ax, (p_cx, pratica["bottom"]), (la["x"] + la["w"]/2, la["ytop"]), "HaVersioni",
           many1=False, many2=True, mand1=False, mand2=True, name_off=(1.8, 0))
    # Produce: una pratica produce 0..1 Transcript; ogni Transcript ha 1 pratica (totale) -> 1:1.
    _assoc(ax, (pratica["x"] + pratica["w"], pratica["bottom"] + 0.6),
           (tor["x"], tor["ytop"] - 0.4), "Produce",
           many1=False, many2=False, mand1=False, mand2=True, name_off=(0.7, 0.4))
    # Contiene: un LA contiene molti mapping esame (verso molti su MappingEsami, totale).
    _assoc(ax, (la["x"] + la["w"]/2, la["bottom"]), (mapping["x"] + mapping["w"]/2, mapping["ytop"]),
           "Contiene", many1=False, many2=True, mand1=False, mand2=True, name_off=(1.8, 0))

    plt.tight_layout()
    fig.savefig(os.path.join(OUT, "schema_concettuale.png"), dpi=170, bbox_inches="tight")
    plt.close(fig)
    print("schema_concettuale.png OK")


# =============================================================== SCHEMA LOGICO
# Stile "a riquadri semplici": box bianco, intestazione separata da una linea,
# attributi "nome : Tipo" allineati a sinistra, con annotazioni <<PK>> / <<FK(R)>>
# / <<CK>>; frecce sottili che seguono le chiavi esterne (referenziante -> referenziata).
def _plainbox(ax, x, ytop, w, name, rows, rh=0.34, hh=0.52):
    """Relazione disegnata come riquadro bianco con intestazione + attributi.
    rows = lista di stringhe gia' formattate (gli enum lunghi sono spezzati a mano)."""
    h = hh + rh * len(rows)
    ax.add_patch(Rectangle((x, ytop - h), w, h, facecolor="white",
                 edgecolor="#222222", linewidth=1.2, zorder=3))
    ax.plot([x, x + w], [ytop - hh, ytop - hh], color="#222222", lw=1.2, zorder=4)
    ax.text(x + w/2, ytop - hh/2, name, ha="center", va="center", fontsize=9.8,
            fontweight="bold", color=INK, zorder=5)
    for i, txt in enumerate(rows):
        ry = ytop - hh - rh * (i + 0.5)
        ax.text(x + 0.18, ry, txt, ha="left", va="center", fontsize=7.0,
                family="DejaVu Sans Mono", color=INK, zorder=5)
    return {"x": x, "w": w, "ytop": ytop, "h": h, "bottom": ytop - h,
            "left": (x, ytop - h/2), "right": (x + w, ytop - h/2),
            "top": (x + w/2, ytop), "botc": (x + w/2, ytop - h),
            "lpt": lambda fy: (x, ytop - hh - (h - hh) * fy),
            "rpt": lambda fy: (x + w, ytop - hh - (h - hh) * fy)}


def _ortho_arrow(ax, pts, label=None, lpos=None):
    """Connettore ortogonale (segmenti orizzontali/verticali, angoli a 90°) che
    passa per i waypoint `pts`; la punta entra nell'ultimo punto. `label` e' il
    nome dell'associazione, scritto su sfondo bianco vicino alla freccia."""
    from matplotlib.patches import FancyArrowPatch
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    if len(pts) > 2:
        ax.plot(xs[:-1], ys[:-1], color="#222222", lw=1.1, zorder=2,
                solid_capstyle="projecting", solid_joinstyle="miter")
    ax.add_patch(FancyArrowPatch(pts[-2], pts[-1], arrowstyle="-|>",
                 mutation_scale=12, color="#222222", lw=1.1, zorder=2))
    if label:
        lx, ly = lpos if lpos else ((xs[0] + xs[-1]) / 2, (ys[0] + ys[-1]) / 2)
        ax.text(lx, ly, label, fontsize=7.4, fontweight="bold", color=AMARANTO,
                ha="center", va="center", zorder=6,
                bbox=dict(boxstyle="round,pad=0.12", fc="white", ec="none", alpha=0.95))


def schema_logico():
    fig, ax = plt.subplots(figsize=(16.5, 12.5))
    fig.patch.set_facecolor("#f5f5f5"); ax.set_facecolor("#f5f5f5")
    ax.set_xlim(0, 27); ax.set_ylim(0, 22); ax.axis("off")

    utente = _plainbox(ax, 9.4, 19.6, 7.4, "utente", [
        "id            : int    <<PK>>",
        "nome          : String",
        "cognome       : String",
        "email         : String",
        "password_hash : String",
        "salt          : String",
        "ruolo ('studente', 'docente_referente',",
        "       'ufficio_overseas')",
        "matricola     : String",
        "dipartimento  : String",
        "UNIQUE(email)",
    ])
    istituto = _plainbox(ax, 19.6, 21.4, 6.6, "istituto_partner", [
        "id       : int    <<PK>>",
        "nome     : String",
        "paese    : String",
        "citta    : String",
        "sito_web : String",
    ])
    pratica = _plainbox(ax, 18.6, 18.0, 8.0, "pratica_mobilita", [
        "id          : int  <<PK>>",
        "id_utente   : int  <<FK(utente)>>",
        "id_docente  : int  <<FK(utente)>>",
        "id_istituto : int  <<FK(istituto_partner)>>",
        "anno_accademico  : String",
        "periodo_previsto ('primo_semestre',",
        "       'secondo_semestre', 'anno_intero')",
        "stato ('creata', 'in_attesa_approvazione_la',",
        "       'pre_partenza_completata', 'mobilita_in_corso',",
        "       'in_riconoscimento_esami', 'chiusa', 'annullata')",
        "data_arrivo_effettiva   : date",
        "data_partenza_effettiva : date",
        "pre_partenza_completata_da : int <<FK(utente)>>",
        "pre_partenza_completata_at : date",
        "chiusa_da : int <<FK(utente)>>",
        "chiusa_at : date",
        "cancellazione_da : int <<FK(utente)>>",
        "cancellazione_at : date",
        "cancellazione_motivazione : String",
    ])
    la = _plainbox(ax, 9.4, 13.4, 7.6, "learning_agreement", [
        "id         : int  <<PK>>",
        "id_pratica : int  <<FK(pratica_mobilita)>>",
        "versione   : int",
        "file_path  : String",
        "file_name  : String",
        "data_caricamento     : date",
        "descrizione_modifica : String",
        "stato ('bozza', 'in_attesa',",
        "       'approvato', 'rifiutato')",
        "data_decisione      : date",
        "motivazione_rifiuto : String",
        "proposto_da    : int <<FK(utente)>>",
        "revisionato_da : int <<FK(utente)>>",
        "UNIQUE(id_pratica, versione)",
    ])
    mapping = _plainbox(ax, 0.4, 15.0, 8.2, "mapping_esami", [
        "id    : int  <<PK>>",
        "id_la : int  <<FK(learning_agreement)>>",
        "codice_estero  : String",
        "titolo_estero  : String",
        "crediti_estero : int",
        "codice_cafoscari  : String",
        "titolo_cafoscari  : String",
        "crediti_cafoscari : int",
        "voto_ottenuto    : int",
        "data_superamento : date",
        "esito_riconoscimento ('approvato',",
        "       'rifiutato', 'in_attesa')",
        "nota_riconoscimento : String",
        "data_decisione_riconoscimento : date",
        "valutato_da : int <<FK(utente)>>",
    ])
    tor = _plainbox(ax, 1.0, 6.6, 7.0, "transcript_of_records", [
        "id         : int  <<PK>>",
        "id_pratica : int  <<FK(pratica_mobilita)>> <<CK>>",
        "file_path  : String",
        "file_name  : String",
        "data_caricamento : date",
    ])

    # Frecce FK ortogonali (referenziante -> referenziata): la punta entra nella
    # tabella referenziata. Ogni freccia porta il nome dell'associazione.
    RH, HH = 0.34, 0.52
    def rowy(b, i):   # y del centro della riga-attributo i-esima di un box
        return b["ytop"] - HH - RH * (i + 0.5)

    ux_r = utente["x"] + utente["w"]                  # bordo destro di utente
    px_l = pratica["x"]                               # bordo sinistro di pratica
    px_c = pratica["x"] + pratica["w"] / 2            # centro orizzontale di pratica
    la_r = la["x"] + la["w"]                          # bordo destro di learning_agreement
    map_r = mapping["x"] + mapping["w"]               # bordo destro di mapping_esami

    # Presenta: pratica.id_utente (riga 1) -> utente
    _ortho_arrow(ax, [(px_l, rowy(pratica, 1)), (ux_r, rowy(pratica, 1))],
                 "Presenta", ((px_l + ux_r) / 2, rowy(pratica, 1) + 0.30))
    # Referente: pratica.id_docente (riga 2) -> utente
    _ortho_arrow(ax, [(px_l, rowy(pratica, 2)), (ux_r, rowy(pratica, 2))],
                 "Referente", ((px_l + ux_r) / 2, rowy(pratica, 2) - 0.30))
    # Ospita: pratica.id_istituto -> istituto_partner (verticale)
    _ortho_arrow(ax, [(px_c, pratica["ytop"]), (px_c, istituto["bottom"])],
                 "Ospita", (px_c + 1.0, (pratica["ytop"] + istituto["bottom"]) / 2))
    # HaVersioni: learning_agreement.id_pratica (riga 1) -> pratica
    _ortho_arrow(ax, [(la_r, rowy(la, 1)), (px_l, rowy(la, 1))],
                 "HaVersioni", ((la_r + px_l) / 2, rowy(la, 1) + 0.30))
    # Produce: transcript_of_records.id_pratica -> pratica (a gomito)
    ty = rowy(tor, 1); ex = pratica["x"] + 2.4
    _ortho_arrow(ax, [(tor["x"] + tor["w"], ty), (ex, ty), (ex, pratica["bottom"])],
                 "Produce", ((tor["x"] + tor["w"] + ex) / 2, ty + 0.30))
    # Contiene: mapping_esami.id_la -> learning_agreement
    cy = 11.0
    _ortho_arrow(ax, [(map_r, cy), (la["x"], cy)],
                 "Contiene", ((map_r + la["x"]) / 2, cy + 0.30))

    plt.tight_layout()
    fig.savefig(os.path.join(OUT, "schema_logico.png"), dpi=170, bbox_inches="tight")
    plt.close(fig)
    print("schema_logico.png OK")


if __name__ == "__main__":
    schema_concettuale()
    schema_logico()

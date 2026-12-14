"""
Converte relazione.md -> relazione.pdf (puro Python, via PyMuPDF / fitz.Story).
Stile ispirato al template di Ateneo: colore amaranto Ca' Foscari, logo in copertina.

Uso:  ../back-end/.venv/bin/python build_pdf.py
"""
import os
import re
import markdown
import fitz   # PyMuPDF

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "relazione.md")
OUT = os.path.join(HERE, "relazione.pdf")

AMARANTO = "#A80030"
AMARANTO2 = "#8a1130"

raw = open(SRC, encoding="utf-8").read()

# --- frontmatter YAML: lo togliamo dal corpo e ne estraiamo i metadati -------
meta = {}
m = re.match(r"^---\n(.*?)\n---\n", raw, re.S)
body_md = raw
if m:
    for line in m.group(1).splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip()] = v.strip().strip('"')
    body_md = raw[m.end():]

# i \newpage del sorgente non servono con l'impaginazione automatica di Story
body_md = body_md.replace("\\newpage", "")

# indice generato dalle intestazioni
body_md = "[TOC]\n\n" + body_md

body_html = markdown.markdown(
    body_md,
    extensions=["extra", "tables", "fenced_code", "toc", "sane_lists"],
    extension_configs={"toc": {"title": "Indice"}},
)

title = meta.get("title", "Relazione di progetto")
subtitle = meta.get("subtitle", "")
author = meta.get("author", "")
date = meta.get("date", "")

CSS = f"""
body {{ font-family: sans-serif; font-size: 10.5pt; color: #1a1a1a; line-height: 1.4; }}
h1 {{ font-size: 17pt; color: {AMARANTO}; margin-top: 16pt; margin-bottom: 5pt;
     border-bottom: 2px solid {AMARANTO}; }}
h2 {{ font-size: 13pt; color: {AMARANTO2}; margin-top: 12pt; margin-bottom: 3pt; }}
h3 {{ font-size: 11.5pt; color: {AMARANTO2}; margin-top: 9pt; }}
p  {{ text-align: justify; margin: 4pt 0; }}
a  {{ color: {AMARANTO}; }}
code {{ font-family: monospace; font-size: 9pt; color: #b0345a; }}
pre {{ background: #f5f5f7; border: 1px solid #dddddd; padding: 6pt;
      font-family: monospace; font-size: 8.4pt; color: #20303f; }}
pre code {{ color: #20303f; }}
table {{ width: 100%; margin: 6pt 0; font-size: 9.5pt; }}
th {{ background-color: {AMARANTO}; color: #ffffff; border: 1px solid {AMARANTO};
     padding: 3pt 5pt; text-align: left; }}
td {{ border: 1px solid #c5cdd6; padding: 3pt 5pt; }}
blockquote {{ background: #fff8e6; border-left: 3px solid #e0b33a;
             margin: 6pt 0; padding: 4pt 9pt; color: #5a4a1a; }}
img {{ width: 100%; }}
div.toc {{ background: #f7f7f9; border: 1px solid #dddddd; padding: 5pt 12pt; }}
div.toc ul {{ list-style-type: none; }}
div.toc a {{ color: {AMARANTO2}; }}
.toctitle {{ font-size: 13pt; color: {AMARANTO}; font-weight: bold; }}
"""

COVER_HTML = f"""
<div style="text-align:center;">
  <p style="margin-top:150pt; text-align:center;"><img src="img/logo_cafoscari.png" style="width:240pt;"></p>
  <p style="font-size:25pt; color:{AMARANTO}; font-weight:bold; font-family:serif; margin-top:24pt; text-align:center;">{title}</p>
  <p style="font-size:14pt; color:#222222; font-weight:bold; text-align:center;">{subtitle}</p>
  <p style="font-size:12pt; color:#333333; margin-top:90pt; text-align:center;">{author}</p>
  <p style="font-size:11pt; color:#555555; text-align:center;">{date}</p>
</div>
"""

# Ogni diagramma apre una nuova pagina (verticale): viene disegnato a piena
# larghezza in cima alla pagina, e il testo prosegue sotto. Cosi' fitz.Story non lo
# rimpicciolisce per farlo stare nello spazio rimasto e le pagine non restano semivuote.
_PB = "<!--PB-->"
body_html = re.sub(r'(<p>\s*<img\b)', _PB + r"\1", body_html)
BODY_SEGMENTS = [seg for seg in body_html.split(_PB) if seg.strip()]

A4 = fitz.paper_rect("a4")
MARGIN = 56
WHERE = fitz.Rect(MARGIN, MARGIN, A4.width - MARGIN, A4.height - MARGIN)
arch = fitz.Archive(HERE)
writer = fitz.DocumentWriter(OUT)


def flow(html, css):
    story = fitz.Story(html=html, user_css=css, em=12, archive=arch)
    more = 1
    while more:
        dev = writer.begin_page(A4)
        more, _ = story.place(WHERE)
        story.draw(dev)
        writer.end_page()


flow(COVER_HTML, CSS)
for _seg in BODY_SEGMENTS:
    flow(f"<html><head></head><body>{_seg}</body></html>", CSS)
writer.close()

n = fitz.open(OUT).page_count
print(f"OK -> {OUT}  ({os.path.getsize(OUT)//1024} KB, {n} pagine)")

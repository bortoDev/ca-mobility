"""
Package di utility condivise.

Moduli:
    decorators.py  →  role_required(ruolo)  decoratore per proteggere le route
    files.py       →  save_upload(), allowed_file()  gestione upload LA e TdR
"""

from utils.decorators import role_required
from utils.files      import save_upload, allowed_file

__all__ = [
    "role_required",
    "save_upload",
    "allowed_file",
]
"""

file di init per unire tutti i modelli e creare l'istanza condivisa di SQLAlchemy (db) usata in tutto il progetto

"""

import sqlite3
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import event
from sqlalchemy.engine import Engine


db = SQLAlchemy()


# SQLite non applica i vincoli di FOREIGN KEY (quindi nemmeno ON DELETE CASCADE /
# ON UPDATE CASCADE) se non viene attivato esplicitamente per ogni connessione.
# Lo abilitiamo qui, cosi' i vincoli referenziali dichiarati nei modelli e in
# schema.sql sono realmente garantiti dal database (non solo dall'ORM).
@event.listens_for(Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, connection_record):
    if isinstance(dbapi_connection, sqlite3.Connection):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

from models.user                import User              
from models.institution         import Institution        
from models.application         import Application        
from models.learning_agreement  import LearningAgreement  
from models.exam                import Exam               
from models.transcript          import Transcript         
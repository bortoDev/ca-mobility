import express, { Router } from 'express';
import path = require('path');
import fs = require('fs');
import multer = require('multer');
import { auth, ensureAuthorized, ensureStudentRole } from '../middleware';
import * as mobilityApplication from '../models/mobilityApplication';

// rotte per upload e visualizzazione del transcript of records:
// GET   /api/applications/:id/transcript  visualizza l'ultima versione del ToR (studente, referente, staff)
// POST  /api/applications/:id/transcript  upload nuova versione del ToR (solo studente proprietario, in stato "mobility_in_progress" o "under_exam_recognition")


const router = Router({ mergeParams: true }); // mergeParams: true per accedere a req.params.id del router padre

// stati in cui è permesso l'upload del transcript of records
const allowedToRStatuses = ['mobility_in_progress', 'under_exam_recognition'];

// diskStorage di multer: dove e come salvare i file caricati su disco
const storageTranscriptOfRecords = multer.diskStorage({

    // cartella di destinazione dei file caricati
    destination: (req, file, cb) => {
        const uploadDir = './uploads/transcripts';

        // se la cartella non esiste la creiamo (anche le cartelle padre)
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }

        cb(null, uploadDir);
    },

    // nome con cui salvare il file su disco: id pratica + timestamp per evitare collisioni
    filename: (req, file, cb) => {
        const uniqueName = `${req.params.id}_${Date.now()}${path.extname(file.originalname)}`;
        cb(null, uniqueName);
    }
});

// istanza di multer usata come middleware per l'upload del ToR
// storage: dove e come salvare i file
// limits: dimensione massima del file (10MB)
// fileFilter: accettiamo solo PDF (mimetype "application/pdf")
const uploadTranscriptOfRecords = multer({

    storage: storageTranscriptOfRecords,

    limits: {
        fileSize: 10 * 1024 * 1024 // 10MB in byte
    },

    fileFilter: (req, file, cb) => {
        if (file.mimetype === 'application/pdf') {
            cb(null, true); // accetta il file se è un PDF
        } else {
            cb(new Error('Only PDF files are allowed')); // rifiuta il file se non è un PDF
        }
    }
});

// upload del transcript of records di una pratica: solo lo studente proprietario, dopo la fine
// della mobilità, così il referente può revisionare gli esami sostenuti e lo studente può
// caricare il ToR con i voti finali
router.post('/',
    auth,
    ensureStudentRole,
    ensureAuthorized,
    uploadTranscriptOfRecords.single('file'),
    (req: express.Request, res: express.Response, next: express.NextFunction) => {

    const file = req.file;

    // controlliamo che multer abbia elaborato il file
    if (!file) {
        return next({ statusCode: 400, error: true, errormessage: "No file uploaded" });
    }

    // la pratica deve esistere, essere dello studente ed essere nello stato giusto, poi aggiungiamo la nuova versione
    mobilityApplication.getModel().findOne({
        _id: req.params.id,
        student: req.auth.id
    }).then((application) => {
        if (!application) {
            fs.unlinkSync(file.path);
            return Promise.reject({ statusCode: 404, errormessage: "Application not found" });
        }

        // la pratica deve essere nello stato giusto per caricare il transcript of records
        if (!allowedToRStatuses.includes(application.status))  {
            fs.unlinkSync(file.path);
            return Promise.reject({
                statusCode: 400,
                errormessage: `Cannot upload Transcript of Records: application is in status '${application.status}', expected one of ['mobility_in_progress', 'under_exam_recognition']`
            });
        }

        const transcripts = application.documentVersions.filter(
            d => d.documentType === 'transcript_of_records'
        );
        const newVersion = transcripts.length > 0
            ? Math.max(...transcripts.map(d => d.versionNumber)) + 1
            : 1;

        // aggiungiamo la nuova versione del documento alla pratica
        application.documentVersions.push({
            filePath:      file.path,
            fileName:      file.originalname,
            documentType:  'transcript_of_records',
            versionNumber: newVersion,
            uploadedBy:    req.auth.id,
            uploadedAt:    new Date()
        });

        // se siamo ancora in mobility_in_progress cambiamo stato, altrimenti restiamo in under_exam_recognition
        if (application.status === 'mobility_in_progress') {
            application.status = 'under_exam_recognition';

            // entrando nella fase di riconoscimento, le approvazioni della mappatura pre-partenza
            // vengono azzerate, così il referente ri-approva ogni esame insieme al voto ora disponibile
            // nel Transcript of Records (riconoscimento finale).
            application.examMappings.forEach((e) => {
                e.recognitionDecision = 'pending';
                e.set('recognitionNote', undefined);
                e.set('recognitionDate', undefined);
                e.set('recognitionReviewedBy', undefined);
            });
        }


        return application.save();

    }).then((updated) => {
        return res.status(200).json({
            error: false,
            errormessage: "",
            application: updated
        });
    }).catch((reason) => {
        return next({
            statusCode: reason.statusCode || 500,
            error: true,
            errormessage: reason.errormessage || "DB error: " + reason
        });
    });
},
    // gestione degli errori di multer durante l'upload (es. file troppo grande o non PDF):
    // restituiamo un 400 pulito invece di lasciar passare l'errore grezzo al gestore generico.
    (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
        if (err instanceof multer.MulterError ||
            (err instanceof Error && err.message === 'Only PDF files are allowed')) {
            return res.status(400).json({ error: true, errormessage: err.message });
        }
        return next(err);
    }
);

// restituisce l'ultima versione del transcript of records di una pratica
router.get('/', auth, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    mobilityApplication.getModel().findById(req.params.id)
        .then((application) => {
            if (!application) return Promise.reject({ statusCode: 404, errormessage: "Application not found" });

            const transcripts = application.documentVersions.filter(
                d => d.documentType === 'transcript_of_records'
            );

            // se non esiste
            if (transcripts.length === 0) return Promise.reject({ statusCode: 404, errormessage: "No transcript found" });

            // prendiamo l'ultima versione
            const latest = transcripts.reduce((prev, curr) =>
                curr.versionNumber > prev.versionNumber ? curr : prev
            );

            // controlliamo che il file esista su disco prima di inviarlo, altrimenti 404
            if (!fs.existsSync(latest.filePath))
                return Promise.reject({ statusCode: 404, errormessage: "File not found on disk" });


            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', 'inline; filename="' + latest.fileName + '"');
            res.sendFile(path.resolve(latest.filePath));
        })
        .catch((reason) => {
            return next({
                statusCode: reason.statusCode || 500,
                error: true,
                errormessage: reason.errormessage || "DB error: " + reason
            });
        });
});

export default router;

import express, { Router } from 'express';
import path = require('path');
import fs = require('fs');
import multer = require('multer');
import mongoose = require('mongoose');
import { auth, getRole, ensureStudentRole, ensureAuthorized, ensureCoordinatorRole } from '../middleware';
import * as mobilityApplication from '../models/mobilityApplication';


// rotte per upload e visualizzazione del learning agreement:
// GET   /api/applications/:id/learning_agreement  visualizza l'ultima versione del LA (studente, referente, staff)
// POST  /api/applications/:id/learning_agreement  upload nuova versione del LA (solo studente proprietario, solo in stato "created" o "waiting_for_la_approval")
// PATCH /api/applications/:id/learning_agreement/review  revisione del LA da parte del referente (approva o rifiuta con motivazione), solo in stato "waiting_for_la_approval"

const router = Router({ mergeParams: true }); // mergeParams: true per accedere a req.params.id del router padre


// diskStorage di multer: dove e come salvare i file caricati su disco
const storageLearningAgreement = multer.diskStorage({

    // cartella di destinazione dei file caricati
    destination: (req, file, cb) => {
        const uploadDir = './uploads/learning_agreements';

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

// istanza di multer usata come middleware per l'upload dei documenti
// storage: dove e come salvare i file
// limits: dimensione massima del file (10MB)
// fileFilter: accettiamo solo PDF (mimetype "application/pdf")
const uploadLearningAgreement = multer({

    storage: storageLearningAgreement,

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

// restituisce l'ultima versione del learning agreement di una pratica
router.get('/', auth, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    let filter: any = { _id: req.params.id };

    // controllo di autorizzazione in base al ruolo
    switch (getRole(req)) {
        case 'student':
            filter.student = req.auth.id;
            break;
        case 'academic_coordinator':
            filter.coordinator = req.auth.id;
            break;
        case 'overseas_staff':
            break;
        default:
            return next({ statusCode: 403, error: true, errormessage: "Unauthorized role" });
    }

    mobilityApplication.getModel().findOne(filter)
        .then((application) => {
            if (!application) return Promise.reject({ statusCode: 404, errormessage: "Application not found" });

            const docs = application.documentVersions.filter(
                d => d.documentType === 'learning_agreement'
            );

            // se non esiste
            if (docs.length === 0) return Promise.reject({ statusCode: 404, errormessage: "No learning agreement found" });

            // prendiamo l'ultima versione
            const latest = docs.reduce((prev, curr) =>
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

// upload del learning agreement per una pratica, con multer che gestisce file e validazione
router.post('/',
    auth,
    ensureStudentRole,
    ensureAuthorized,
    uploadLearningAgreement.single('file'), // 'file' è il nome del campo form-data inviato dal client
    (req: express.Request, res: express.Response, next: express.NextFunction) => {

    // controlliamo che multer abbia elaborato il file e popolato req.file
    if (!req.file) {
        return next({ statusCode: 400, error: true, errormessage: 'No file uploaded' });
    }

    const applicationId = req.params.id;

    mobilityApplication.getModel().findById(applicationId).then((application) => {

        if (!application) {
            // togliamo il file già salvato su disco da multer, poi rifiutiamo
            try { fs.unlinkSync(req.file!.path); } catch { /* ignoriamo errori su disco */ }
            return Promise.reject({ statusCode: 404, error: true, errormessage: 'Application not found' });
        }

        // upload permesso solo in "created" (primo upload) o "waiting_for_la_approval" (LA rifiutato -> ricarico)
        const allowedStatuses: string[] = ['created', 'waiting_for_la_approval'];
        if (!allowedStatuses.includes(application.status)) {
            try { fs.unlinkSync(req.file!.path); } catch { /* ignoriamo errori su disco */ }
            return Promise.reject({
                statusCode: 400,
                error: true,
                errormessage: `Cannot upload LA in status: ${application.status}`
            });
        }

        // calcoliamo il numero di versione successivo contando i LA già presenti
        const existingLaVersions = application.documentVersions.filter(
            (doc) => doc.documentType === 'learning_agreement'
        );
        const nextVersionNumber = existingLaVersions.length + 1;

        // costruiamo il nuovo DocumentVersion con i metadati del file popolati da multer
        const newDocumentVersion = {
            filePath:      req.file!.path,        // percorso su disco
            fileName:      req.file!.originalname, // nome originale inviato dal client
            documentType:  'learning_agreement' as const,
            versionNumber: nextVersionNumber,
            uploadedBy:    req.auth.id,            // id studente dal payload JWT
            uploadedAt:    new Date(),
        };

        // aggiungiamo la nuova versione all'array documentVersions
        application.documentVersions.push(newDocumentVersion as any);

        // passiamo allo stato waiting_for_la_approval così il referente può revisionare
        application.status = 'waiting_for_la_approval';

        return application.save();

    }).then((updatedApplication) => {

        return res.status(200).json({
            error: false,
            errormessage: '',
            application: updatedApplication
        });

    }).catch((reason) => {
        return next({
            statusCode: reason.statusCode || 500,
            error: true,
            errormessage: reason.errormessage || 'DB error: ' + reason
        });
    });
},
    // gestione degli errori di multer durante l'upload
    (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
        if (err instanceof multer.MulterError ||
            (err instanceof Error && err.message === 'Only PDF files are allowed')) {
            return res.status(400).json({ error: true, errormessage: err.message });
        }
        return next(err);
    }

);


// il referente revisiona il learning agreement e lo approva o rifiuta
router.patch('/review', auth, ensureCoordinatorRole, ensureAuthorized, async (req, res, next) => {
    try {

        // controlliamo che l'id della pratica sia presente
        const appId = req.params.id;
        if (!appId)
            return next({ statusCode: 400, error: true, errormessage: "Application ID required" });

        // estraiamo la decisione dal body
        const { decision, motivation } = req.body as {
            decision: 'approved' | 'rejected';
            motivation?: string;
        };

        // la decisione deve essere "approved" o "rejected"; se "rejected" serve la motivazione
        if (!decision || !['approved', 'rejected'].includes(decision)) {
            return next({ statusCode: 400, error: true, errormessage: "Decision must be 'approved' or 'rejected'" });
        }
        if (decision === 'rejected' && !motivation) {
            return next({ statusCode: 400, error: true, errormessage: "Motivation is required when rejecting" });
        }

        // troviamo la pratica per id
        const application = await mobilityApplication.getModel().findById(appId);
        if (!application) return next({ statusCode: 404, error: true, errormessage: "Application not found" });

        // la pratica deve essere nello stato giusto per revisionare il LA
        if (application.status !== 'waiting_for_la_approval') {
            return next({ statusCode: 400, error: true, errormessage: "Application is not waiting for Learning Agreement approval" });
        }

        // troviamo l'ultima versione del LA della pratica (se esiste)
        const laVersions = application.documentVersions.filter(
            (d) => d.documentType === 'learning_agreement'
        );
        if (laVersions.length === 0) {
            return next({ statusCode: 400, error: true, errormessage: "No Learning Agreement uploaded yet" });
        }
        const latestLA = laVersions[laVersions.length - 1];
        if (!latestLA) {
            return next({ statusCode: 400, error: true, errormessage: "No Learning Agreement uploaded yet" });
        }


        // aggiungiamo una nuova review all'array laReviews con la decisione e la motivazione (se rifiutato)
        application.laReviews.push({
            documentVersionId: latestLA._id,
            decision,
            motivation: motivation ?? undefined,
            reviewedBy: req.auth.id,
            reviewedAt: new Date()
        } as any);

        // approvare il LA significa approvare il DOCUMENTO. La pratica passa a
        // 'learning_agreement_approved' solo quando SIA il documento è approvato SIA ogni
        // mappatura esami è già stata approvata dal referente (via /exams/:id/approve in
        // questa stessa fase 'waiting_for_la_approval'). Altrimenti resta in attesa, così il
        // referente può ancora approvare le mappature mancanti.
        // Rifiutare il documento riporta la pratica a 'created' per un nuovo upload del LA.
        if (decision === 'approved') {
            const allExamsApproved = application.examMappings.length > 0 &&
                application.examMappings.every(e => e.recognitionDecision === 'approved');
            if (allExamsApproved) {
                application.status = 'learning_agreement_approved';
            }
        } else { // rifiutato
            application.status = 'created';
        }

        await application.save();

        return res.status(200).json({
            error: false,
            errormessage: '',
            application
        });

    } catch (err) {
        return next({ statusCode: 500, error: true, errormessage: "Internal server error" });
    }
});


// lista delle modifiche proposte per una pratica
router.get('/modifications', auth, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    mobilityApplication.getModel().findById(req.params.id)
        .then((application) => {
            if (!application) return Promise.reject({ statusCode: 404, errormessage: "Application not found" });
            return res.status(200).json({
                error: false,
                errormessage: "",
                laModifications: application.laModifications
            });
        })
        .catch((reason) => {
            return next({
                statusCode: reason.statusCode || 500,
                error: true,
                errormessage: reason.errormessage || "DB error: " + reason
            });
        });
});

// lo studente propone una modifica al LA / alla mappatura esami (con un nuovo file LA)
router.post('/modifications',
    auth,
    ensureStudentRole,
    ensureAuthorized,
    uploadLearningAgreement.single('file'), // nuovo Learning Agreement (PDF)
    (req: express.Request, res: express.Response, next: express.NextFunction) => {

    // il nuovo file LA è obbligatorio: una modifica implica sempre un nuovo Learning Agreement
    if (!req.file) {
        return next({ statusCode: 400, error: true, errormessage: 'A new Learning Agreement file is required' });
    }

    const { description } = req.body;

    // la mappatura esami arriva come json, la facciamo il parsing
    let newExamMappings: any[];
    try {
        newExamMappings = typeof req.body.examMappings === 'string'
            ? JSON.parse(req.body.examMappings)
            : req.body.examMappings;
    } catch {
        if (req.file) fs.unlinkSync(req.file.path);
        return next({ statusCode: 400, error: true, errormessage: 'examMappings must be a valid JSON array' });
    }

    // validazione del body
    if (!description || typeof description !== 'string') {
        if (req.file) fs.unlinkSync(req.file.path);
        return next({ statusCode: 400, error: true, errormessage: 'A textual description of the modification is required' });
    }
    if (!Array.isArray(newExamMappings) || newExamMappings.length === 0) {
        if (req.file) fs.unlinkSync(req.file.path);
        return next({ statusCode: 400, error: true, errormessage: 'examMappings must be a non-empty array' });
    }
    // ogni mappatura proposta deve avere i campi obbligatori
    for (const m of newExamMappings) {
        if (!m.foreingCourseCode || !m.foreingCourseTitle || !m.foreingCourseCredits ||
            !m.homeCourseCode    || !m.homeCourseTitle    || !m.homeCourseCredits) {
            if (req.file) fs.unlinkSync(req.file.path);
            return next({ statusCode: 400, error: true, errormessage: 'Each exam mapping must contain all required fields' });
        }
    }

    mobilityApplication.getModel().findById(req.params.id).then((application) => {

        if (!application) {
            if (req.file) fs.unlinkSync(req.file.path);
            return Promise.reject({ statusCode: 404, errormessage: 'Application not found' });
        }

        // le modifiche sono permesse solo durante il periodo di mobilità
        if (application.status !== 'mobility_in_progress') {
            if (req.file) fs.unlinkSync(req.file.path);
            return Promise.reject({
                statusCode: 400,
                errormessage: `Cannot propose a modification in status '${application.status}' (expected 'mobility_in_progress')`
            });
        }

        // una sola modifica in attesa alla volta
        const alreadyPending = application.laModifications.some((m) => m.status === 'pending');
        if (alreadyPending) {
            if (req.file) fs.unlinkSync(req.file.path);
            return Promise.reject({ statusCode: 400, errormessage: 'There is already a pending modification under review' });
        }

        // 1) snapshot delle mappature ATTUALI per poterle ripristinare in caso di rifiuto
        const previousExamMappings = application.examMappings.map((e) => e.toObject());

        // 2) registriamo la nuova versione del Learning Agreement caricata con questa proposta
        const existingLaVersions = application.documentVersions.filter(
            (doc) => doc.documentType === 'learning_agreement'
        );
        const nextVersionNumber = existingLaVersions.length + 1;
        const newLaVersionId = new mongoose.Types.ObjectId();

        application.documentVersions.push({
            _id:           newLaVersionId,
            filePath:      req.file!.path,
            fileName:      req.file!.originalname,
            documentType:  'learning_agreement',
            versionNumber: nextVersionNumber,
            uploadedBy:    req.auth.id,
            uploadedAt:    new Date(),
        } as any);

        // 3) applichiamo (provvisoriamente) le mappature proposte, riportando il riconoscimento a pending
        application.examMappings.splice(0, application.examMappings.length);
        for (const m of newExamMappings) {
            application.examMappings.push({
                foreingCourseCode:    m.foreingCourseCode,
                foreingCourseTitle:   m.foreingCourseTitle,
                foreingCourseCredits: m.foreingCourseCredits,
                homeCourseCode:       m.homeCourseCode,
                homeCourseTitle:      m.homeCourseTitle,
                homeCourseCredits:    m.homeCourseCredits,
                recognitionDecision:  'pending',
            } as any);
        }

        // 4) registriamo la proposta di modifica in attesa
        application.laModifications.push({
            description,
            status:               'pending',
            newDocumentVersionId: newLaVersionId,
            previousExamMappings,
            proposedBy:           req.auth.id,
            proposedAt:           new Date(),
        } as any);

        return application.save();

    }).then((updated) => {
        return res.status(200).json({
            error: false,
            errormessage: '',
            application: updated
        });
    }).catch((reason) => {
        return next({
            statusCode: reason.statusCode || 500,
            error: true,
            errormessage: reason.errormessage || 'DB error: ' + reason
        });
    });
},
    // gestione errori di multer
    (err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
        if (err instanceof multer.MulterError ||
            (err instanceof Error && err.message === 'Only PDF files are allowed')) {
            return res.status(400).json({ error: true, errormessage: err.message });
        }
        return next(err);
    }
);

// il referente revisiona una modifica proposta (approva / rifiuta + motivazione).
// In caso di rifiuto si ripristinano la mappatura esami precedente e il LA precedente.
router.patch('/modifications/:modId/review', auth, ensureCoordinatorRole, ensureAuthorized, async (req, res, next) => {
    try {

        const { decision, motivation } = req.body as {
            decision: 'approved' | 'rejected';
            motivation?: string;
        };
        // sull'approvazione la motivazione è opzionale; qui controlliamo solo il TIPO.
        // Diventa obbligatoria sul rifiuto (controllo sotto), come da specifica.
        if (motivation !== undefined && typeof motivation !== 'string') {
            return next({ statusCode: 400, error: true, errormessage: "Motivation must be a string" });
        }

        const { modId } = req.params;
        if(modId === undefined) {
            return next({ statusCode: 400, error: true, errormessage: "Modification ID is required" });
        }

        if (!decision || !['approved', 'rejected'].includes(decision)) {
            return next({ statusCode: 400, error: true, errormessage: "Decision must be 'approved' or 'rejected'" });
        }
        if (decision === 'rejected' && !motivation) {
            return next({ statusCode: 400, error: true, errormessage: "Motivation is required when rejecting" });
        }

        const application = await mobilityApplication.getModel().findById(req.params.id);
        if (!application) return next({ statusCode: 404, error: true, errormessage: "Application not found" });

        const modification = application.laModifications.id(modId);
        if (!modification) return next({ statusCode: 404, error: true, errormessage: "Modification not found" });
        if (modification.status !== 'pending') {
            return next({ statusCode: 400, error: true, errormessage: "Modification has already been reviewed" });
        }

        if (decision === 'rejected') {
            // ripristiniamo le mappature precedenti esattamente com'erano
            application.examMappings.splice(0, application.examMappings.length);
            for (const prev of modification.previousExamMappings) {
                application.examMappings.push(prev as any);
            }

            // ripristiniamo il LA precedente: eliminiamo la nuova versione caricata con la proposta
            const newDoc = application.documentVersions.id(modification.newDocumentVersionId);
            if (newDoc) {
                try { if (fs.existsSync(newDoc.filePath)) fs.unlinkSync(newDoc.filePath); } catch { /* ignoriamo errori su disco */ }
                newDoc.deleteOne();
            }
        }
        // sull'approvazione le mappature provvisorie + il nuovo LA restano così come sono

        modification.status     = decision;
        modification.reviewedBy = req.auth.id as any;
        modification.reviewedAt = new Date();
        if (decision === 'rejected') modification.motivation = motivation as string;

        await application.save();

        return res.status(200).json({
            error: false,
            errormessage: '',
            application
        });

    } catch (err) {
        return next({ statusCode: 500, error: true, errormessage: "Internal server error" });
    }
});


export default router;

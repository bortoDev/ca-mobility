import express, { Router } from 'express';
import colors = require('colors');
import * as mobilityApplication from '../models/mobilityApplication';
import * as hostInstitution from '../models/hostInstitution';
import mongoose = require('mongoose');
import { auth, getRole, ensureStudentRole, ensureStaffRole , ensureAuthorized , ensureCoordinatorRole} from '../middleware';
import { isLatestLAApproved } from '../models/mobilityApplication';

colors.enabled = true;


// rotte per la mappatura esami:
// GET    /api/applications/:id/exams              lista esami
// POST   /api/applications/:id/exams              aggiunge un esame
// PATCH  /api/applications/:id/exams/:examId      modifica un esame
// DELETE /api/applications/:id/exams/:examId      elimina un esame
// PATCH  /api/applications/:id/exams/:examId/grade   aggiorna voto e data (studente)
// PATCH  /api/applications/:id/exams/:examId/approve approva/rifiuta il riconoscimento (referente)


const router = Router({ mergeParams: true }); // mergeParams: true per accedere a req.params.id del router padre


// stati in cui sono permesse modifiche DIRETTE alla mappatura (aggiungi / modifica / elimina).
// Solo PRIMA della partenza: lo studente costruisce/corregge la mappatura mentre il LA viene
// preparato/revisionato. Durante la mobilità la mappatura può cambiare solo tramite il flusso
// di proposta di modifica del LA (nuovo LA + approvazione del referente), come da specifica.
const allowedStatuses: string[] = ['created', 'waiting_for_la_approval'];



// restituisce tutte le mappature esami di una pratica
router.get('/', auth, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    // troviamo la pratica per id e restituiamo solo il campo examMappings
    mobilityApplication.getModel().findById(req.params.id)
        .then((application) => {
            if (!application) {
                return Promise.reject({ statusCode: 404, errormessage: "Application not found" });
            }

            return res.status(200).json({
                error: false,
                errormessage: "",
                examMappings: application.examMappings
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



// lo studente aggiunge una singola mappatura esame alla pratica
router.post('/', auth, ensureStudentRole, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    const { foreingCourseCode, foreingCourseTitle, foreingCourseCredits,
            homeCourseCode, homeCourseTitle, homeCourseCredits } = req.body;

    // campi obbligatori
    if (!foreingCourseCode || !foreingCourseTitle || !foreingCourseCredits ||
        !homeCourseCode    || !homeCourseTitle    || !homeCourseCredits) {
        return next({ statusCode: 400, error: true, errormessage: "All exam mapping fields are required" });
    }

    // troviamo la pratica per id e id studente, così siamo sicuri che chi scrive sia il proprietario
    mobilityApplication.getModel().findOne({
        _id: req.params.id,
        student: req.auth.id
    }).then((application) => {
        if (!application) {
            return Promise.reject({ statusCode: 404, errormessage: "Application not found" });
        }

        // la pratica deve essere in uno stato che permette di modificare la mappatura
        if (!allowedStatuses.includes(application.status)) {
            return Promise.reject({
                statusCode: 400,
                errormessage: `Cannot add exam mapping in status '${application.status}'`
            });
        }

        // aggiungiamo la nuova mappatura (il riconoscimento parte sempre da pending)
        application.examMappings.push({
            foreingCourseCode,
            foreingCourseTitle,
            foreingCourseCredits,
            homeCourseCode,
            homeCourseTitle,
            homeCourseCredits,
            recognitionDecision: 'pending'
        });

        return application.save();

    }).then((updated) => {
        return res.status(200).json({
            error: false,
            errormessage: "",
            examMappings: updated.examMappings
        });
    }).catch((reason) => {
        return next({
            statusCode: reason.statusCode || 500,
            error: true,
            errormessage: reason.errormessage || "DB error: " + reason
        });
    });
});



// il referente approva o rifiuta il riconoscimento di una mappatura esame
router.patch('/:examId/approve', auth, ensureCoordinatorRole, ensureAuthorized, async (req, res, next) => {
    try {
        // controlliamo che id pratica ed id esame siano presenti
        const { id: appId, examId } = req.params;
        if (!appId || !examId) return next({ statusCode: 400, error: true, errormessage: "Application ID and Exam ID are required" });

        // estraiamo la decisione dal body
        const { recognitionDecision, recognitionNote } = req.body as {
            recognitionDecision: 'approved' | 'rejected';
            recognitionNote?: string;
        };

        if (!recognitionDecision || !['approved', 'rejected'].includes(recognitionDecision)) {
            return next({ statusCode: 400, error: true, errormessage: "recognitionDecision must be 'approved' or 'rejected'" });
        }
        // se la decisione è "rejected" serve una nota, altrimenti è opzionale
        if (recognitionDecision === 'rejected' && !recognitionNote) {
            return next({ statusCode: 400, error: true, errormessage: "recognitionNote is required when rejecting an exam" });
        }

        // troviamo la pratica
        const application = await mobilityApplication.getModel().findById(appId);
        if (!application) return next({ statusCode: 404, error: true, errormessage: "Application not found" });

        // il referente approva un esame in DUE momenti distinti:
        //   1) PRIMA della partenza (stato 'waiting_for_la_approval'): approvazione della
        //      MAPPATURA (OC -> EC). Non c'e' ancora nessun voto.
        //   2) DOPO il rientro (stato 'under_exam_recognition'): RICONOSCIMENTO finale
        //      dell'esame con il voto preso all'estero (dal Transcript of Records).
        const approvalAllowedStatuses = ['waiting_for_la_approval', 'under_exam_recognition'];
        if (!approvalAllowedStatuses.includes(application.status)) {
            return next({ statusCode: 400, error: true, errormessage: "Cannot approve exams in current status" });
        }

        const isRecognitionPhase = application.status === 'under_exam_recognition';

        // troviamo la mappatura esame specifica per id
        const exam = application.examMappings.id(examId);
        if (!exam) return next({ statusCode: 404, error: true, errormessage: "Exam not found" });

        // nella fase di RICONOSCIMENTO un esame può essere APPROVATO solo se lo studente ha già
        // inserito voto e data: il riconoscimento certifica il voto preso all'estero.
        // Un rifiuto non ha mai bisogno del voto.
        if (isRecognitionPhase && recognitionDecision === 'approved' && (!exam.gradeObtained || !exam.examDate)) {
            return next({ statusCode: 400, error: true, errormessage: "Cannot approve recognition: the exam has no grade/date recorded yet" });
        }

        // aggiorniamo la mappatura con decisione, nota e data
        exam.recognitionDecision   = recognitionDecision;
        if (recognitionNote)
            exam.recognitionNote = recognitionNote;
        exam.recognitionDate       = new Date();
        exam.recognitionReviewedBy = new mongoose.Types.ObjectId(req.auth.id);

        const allApproved = application.examMappings.length > 0 &&
            application.examMappings.every((e) => e.recognitionDecision === "approved");

        if (!isRecognitionPhase) {
            // PRE-PARTENZA: la pratica diventa 'learning_agreement_approved' solo quando
            // SIA il documento LA è approvato SIA ogni mappatura esame è approvata.
            if (allApproved && isLatestLAApproved(application)) {
                application.status = "learning_agreement_approved";
            }
        } else {
            // DOPO IL RIENTRO: quando ogni riconoscimento è approvato la fase è completata.
            if (allApproved) {
                application.status = "exam_recognition_completed";
            }
        }
        await application.save();

        return res.status(200).json({
            error: false,
            errormessage: '',
            exam,
            applicationStatus: application.status  // utile per aggiornare il frontend dopo la revisione
        });

    } catch (err) {
        return next({ statusCode: 500, error: true, errormessage: "Internal server error" });
    }
});


// lo studente aggiorna voto e data di una mappatura esame (permesso solo in mobility_in_progress o under_exam_recognition,
// così lo studente può aggiornare il voto anche dopo la mobilità, in attesa della revisione del referente)
router.patch('/:examId/grade', auth, ensureStudentRole, ensureAuthorized, async (req, res, next) => {
    try {

        // controlliamo che l'id esame sia presente
        const examId = req.params.examId;
        if (!examId) return next({ statusCode: 400, error: true, errormessage: "Exam ID is required" });

        // estraiamo voto e data dal body
        const { gradeObtained, examDate } = req.body as {
            gradeObtained: string;
            examDate: string;
        };

        if (!gradeObtained || !examDate) {
            return next({ statusCode: 400, error: true, errormessage: "gradeObtained and examDate are required" });
        }
        if (isNaN(new Date(examDate).getTime())) {
            return next({ statusCode: 400, error: true, errormessage: "examDate is not a valid date" });
        }

        // troviamo la pratica per id e id studente
        const application = await mobilityApplication.getModel().findOne({
            _id: req.params.id,
            student: req.auth.id
        });
        if (!application) return next({ statusCode: 404, error: true, errormessage: "Application not found" });

        // deve essere in uno stato valido per l'inserimento del voto
        const gradeAllowedStatuses = ['mobility_in_progress', 'under_exam_recognition'];
        if (!gradeAllowedStatuses.includes(application.status)) {
            return next({ statusCode: 400, error: true, errormessage: `Cannot update grade in status '${application.status}'` });
        }

        // troviamo la mappatura esame specifica per id
        const exam = application.examMappings.id(examId);
        if (!exam) return next({ statusCode: 404, error: true, errormessage: "Exam not found" });

        // aggiorniamo voto e data
        exam.gradeObtained = gradeObtained;
        exam.examDate = new Date(examDate);

        await application.save();

        return res.status(200).json({
            error: false,
            errormessage: '',
            exam
        });

    } catch (err) {
        return next({ statusCode: 500, error: true, errormessage: "Internal server error" });
    }
});


// lo studente modifica una mappatura esame (solo prima della mobilità, in created / waiting_for_la_approval)
router.patch('/:examId', auth, ensureStudentRole, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    // controlliamo che il parametro examId sia presente
    const examId = req.params.examId;
    if (!examId) {
        return next({ statusCode: 400, error: true, errormessage: "Exam ID is required" });
    }

    // troviamo la pratica per id e id studente per assicurarci che chi scrive sia il proprietario
    mobilityApplication.getModel().findOne({
        _id: req.params.id,
        student: req.auth.id
    }).then((application) => {
        if (!application) {
            return Promise.reject({ statusCode: 404, errormessage: "Application not found" });
        }

        // la pratica deve essere in uno stato che permette di modificare la mappatura
        if (!allowedStatuses.includes(application.status)) {
            return Promise.reject({
                statusCode: 400,
                errormessage: `Cannot update exam mapping in status '${application.status}'`
            });
        }

        // troviamo la mappatura esame specifica per id
        const exam = application.examMappings.id(examId);
        if (!exam) {
            return Promise.reject({ statusCode: 404, errormessage: "Exam mapping not found" });
        }

        const { foreingCourseCode, foreingCourseTitle, foreingCourseCredits,
                homeCourseCode, homeCourseTitle, homeCourseCredits } = req.body;

        // aggiorniamo solo i campi forniti nel body
        if (foreingCourseCode)    exam.foreingCourseCode    = foreingCourseCode;
        if (foreingCourseTitle)   exam.foreingCourseTitle   = foreingCourseTitle;
        if (foreingCourseCredits) exam.foreingCourseCredits = foreingCourseCredits;
        if (homeCourseCode)       exam.homeCourseCode       = homeCourseCode;
        if (homeCourseTitle)      exam.homeCourseTitle      = homeCourseTitle;
        if (homeCourseCredits)    exam.homeCourseCredits    = homeCourseCredits;

        // la mappatura è cambiata: un'eventuale approvazione precedente del referente non
        // vale più, quindi va riapprovata prima che il LA possa avanzare.
        exam.recognitionDecision = 'pending';
        exam.set('recognitionNote', undefined);
        exam.set('recognitionDate', undefined);
        exam.set('recognitionReviewedBy', undefined);

        return application.save();

    }).then((updated) => {
        return res.status(200).json({
            error: false,
            errormessage: "",
            examMappings: updated.examMappings
        });
    }).catch((reason) => {
        return next({
            statusCode: reason.statusCode || 500,
            error: true,
            errormessage: reason.errormessage || "DB error: " + reason
        });
    });
});



// lo studente elimina una mappatura esame
router.delete('/:examId', auth, ensureStudentRole, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    // controlliamo che il parametro examId sia presente
    const examId = req.params.examId;
    if (!examId) {
        return next({ statusCode: 400, error: true, errormessage: "Exam ID is required" });
    }

    // troviamo la pratica per id e id studente per assicurarci che chi scrive sia il proprietario
    mobilityApplication.getModel().findOne({
        _id: req.params.id,
        student: req.auth.id
    }).then((application) => {
        if (!application) {
            return Promise.reject({ statusCode: 404, errormessage: "Application not found" });
        }

        // la pratica deve essere in uno stato che permette di modificare la mappatura
        if (!allowedStatuses.includes(application.status)) {
            return Promise.reject({
                statusCode: 400,
                errormessage: `Cannot delete exam mapping in status '${application.status}'`
            });
        }

        // troviamo la mappatura esame specifica per id
        const exam = application.examMappings.id(examId);
        if (!exam) {
            return Promise.reject({ statusCode: 404, errormessage: "Exam mapping not found" });
        }

        // rimuoviamo la mappatura dall'array
        exam.deleteOne();

        return application.save();

    }).then((updated) => {
        return res.status(200).json({
            error: false,
            errormessage: "",
            examMappings: updated.examMappings
        });
    }).catch((reason) => {
        return next({
            statusCode: reason.statusCode || 500,
            error: true,
            errormessage: reason.errormessage || "DB error: " + reason
        });
    });
});


export default router; // esportiamo il router, usato in index.ts dove vengono registrate tutte le rotte

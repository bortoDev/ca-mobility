import express, { Router } from 'express';
import colors = require('colors');
import * as mobilityApplication from '../models/mobilityApplication';
import * as hostInstitution from '../models/hostInstitution';
hostInstitution.getModel(); // forza l'inizializzazione del model HostInstitution (evita che il compilatore tolga l'import)
import * as User from '../models/user';
User.getModel();            // forza l'inizializzazione del model User
import { auth, getRole, ensureStudentRole, ensureStaffRole , ensureAuthorized } from '../middleware';
import mongoose from 'mongoose';
colors.enabled = true;

// rotte per le pratiche di mobilità:
// GET   /api/applications              lista pratiche (filtrata per ruolo)
// GET   /api/applications/:id          dettaglio (utenti autorizzati)
// GET   /api/applications/:id/documents storico metadati documenti (LA + ToR)
// POST  /api/applications              crea nuova pratica (studente)
// PATCH /api/applications/:id/dates    aggiorna date arrivo/partenza (studente proprietario)
// PATCH /api/applications/:id/pre-departure pre-partenza completata (overseas_staff)
// PATCH /api/applications/:id/close    chiude la pratica (overseas_staff)
// PATCH /api/applications/:id/cancel   annulla la pratica (studente proprietario / overseas_staff)

const router = Router();


// restituisce la lista delle pratiche; quali pratiche si vedono dipende dal ruolo
router.get('/', auth, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    let filter = {};

    // filtra le pratiche in base al ruolo dell'utente
    switch (getRole(req)) {
        case 'student':
            filter = { student: req.auth.id };
            break;
        case 'academic_coordinator':
            filter = { coordinator: req.auth.id };
            break;
        case 'overseas_staff':
            filter = {}; // vede tutto
            break;
        default:
            return next({ statusCode: 403, error: true, errormessage: "Unauthorized role" });
    }

    mobilityApplication.getModel().find(filter)
    .populate('student', 'name surname mail studentID')
    .populate('coordinator', 'name surname mail department')
    .populate('hostInstitution')
    .then((documents) => {
        return res.status(200).json(documents);
    }).catch((reason) => {
        return next({ statusCode: 404, error: true, errormessage: "DB error: " + reason });
    });
});

// restituisce una pratica per id, solo se l'utente è autorizzato a vederla
router.get('/:id', auth, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    let applicationId = req.params.id;

    mobilityApplication.getModel().findById(applicationId)
    .populate('student', 'name surname mail studentID')
    .populate('coordinator', 'name surname mail department')
    .populate('hostInstitution')
    .then((application) => {
        if (!application) {
            return next({ statusCode: 404, error: true, errormessage: "Application not found" });
        }
        return res.status(200).json(application);
    }).catch((reason) => {
        return next({ statusCode: 404, error: true, errormessage: "DB error: " + reason });
    });
});

// restituisce lo storico delle versioni dei documenti (LA e ToR) di una pratica, se autorizzato
router.get('/:id/documents', auth, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    mobilityApplication.getModel().findById(req.params.id)
        .populate('documentVersions.uploadedBy', 'name surname mail role')
        .then((application) => {
            if (!application) return Promise.reject({ statusCode: 404, errormessage: "Application not found" });

            const documents = [...application.documentVersions]
                .sort((a, b) => {
                    if (a.documentType !== b.documentType) return a.documentType < b.documentType ? -1 : 1;
                    return a.versionNumber - b.versionNumber;
                });

            return res.status(200).json({ error: false, errormessage: "", documents });
        })
        .catch((reason) => {
            return next({
                statusCode: reason.statusCode || 500,
                error: true,
                errormessage: reason.errormessage || "DB error: " + reason
            });
        });
});

// lo studente crea una nuova pratica di mobilità
router.post('/', auth, ensureStudentRole, async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
        const { coordinator, hostInstitution: hostInstitutionId, academicYear, mobilityPeriod, examMappings } = req.body;

        // campi obbligatori
        if (!coordinator || !hostInstitutionId || !academicYear || !mobilityPeriod) {
            return next({ statusCode: 400, error: true, errormessage: "Required fields: coordinator, hostInstitution, academicYear, mobilityPeriod" });
        }

        // il periodo di mobilità deve essere uno dei valori ammessi
        if (!['first_semester', 'second_semester', 'full_year'].includes(mobilityPeriod)) {
            return next({ statusCode: 400, error: true, errormessage: "Invalid mobilityPeriod" });
        }

        // gli id devono essere in formato valido
        if (!mongoose.Types.ObjectId.isValid(coordinator) || !mongoose.Types.ObjectId.isValid(hostInstitutionId)) {
            return next({ statusCode: 400, error: true, errormessage: "Invalid coordinator or hostInstitution id" });
        }

        // il referente scelto deve essere davvero un docente referente
        const coord = await User.getModel().findById(coordinator);
        if (!coord || coord.role !== 'academic_coordinator') {
            return next({ statusCode: 400, error: true, errormessage: "The chosen referent is not a valid academic coordinator" });
        }

        // la sede ospitante deve esistere (dalla lista predefinita)
        const host = await hostInstitution.getModel().findById(hostInstitutionId);
        if (!host) {
            return next({ statusCode: 400, error: true, errormessage: "Host institution not found" });
        }

        // mappatura esami iniziale (opzionale): la specifica prevede che lo studente indichi
        // la mappatura già alla creazione, quindi la accettiamo qui (modificabile poi finché
        // la pratica è ancora in 'created' / 'waiting_for_la_approval').
        const initialExamMappings: any[] = [];
        if (examMappings !== undefined) {
            if (!Array.isArray(examMappings)) {
                return next({ statusCode: 400, error: true, errormessage: "examMappings must be an array" });
            }
            for (const m of examMappings) {
                if (!m || !m.foreingCourseCode || !m.foreingCourseTitle || !m.foreingCourseCredits ||
                    !m.homeCourseCode || !m.homeCourseTitle || !m.homeCourseCredits) {
                    return next({ statusCode: 400, error: true, errormessage: "Each exam mapping must contain all required fields" });
                }
                // solo i campi consentiti: il riconoscimento parte sempre da pending
                initialExamMappings.push({
                    foreingCourseCode:    m.foreingCourseCode,
                    foreingCourseTitle:   m.foreingCourseTitle,
                    foreingCourseCredits: m.foreingCourseCredits,
                    homeCourseCode:       m.homeCourseCode,
                    homeCourseTitle:      m.homeCourseTitle,
                    homeCourseCredits:    m.homeCourseCredits,
                    recognitionDecision:  'pending',
                });
            }
        }

        // costruiamo il documento in modo esplicito: il client non può impostare status, revisioni, documenti, date, ecc.
        const created = await mobilityApplication.getModel().create({
            student:         req.auth.id,
            coordinator,
            hostInstitution: hostInstitutionId,
            academicYear,
            mobilityPeriod,
            status:          'created',
            examMappings:    initialExamMappings,
            documentVersions: [],
            laReviews:       [],
            laModifications: [],
        });

        return res.status(201).json({ error: false, errormessage: "", id: created._id, application: created });

    } catch (reason: any) {
        return next({ statusCode: 400, error: true, errormessage: "DB error: " + reason });
    }
});

// lo studente aggiorna le date effettive di arrivo/partenza (solo se proprietario e in stato pre_departure_completed o mobility_in_progress)
router.patch('/:id/dates', auth, ensureStudentRole, ensureAuthorized, (req: express.Request, res: express.Response, next: express.NextFunction) => {
    let applicationId = req.params.id;
    let actualArrivalDate = req.body.actualArrivalDate;
    let actualDepartureDate = req.body.actualDepartureDate;

    // almeno una delle due date deve essere fornita
    if (!actualArrivalDate && !actualDepartureDate) {
        return next({ statusCode: 400, error: true, errormessage: "At least one date is required" });
    }

    // controllo del formato delle date
    if (actualArrivalDate && isNaN(new Date(actualArrivalDate).getTime())) {
        return next({ statusCode: 400, error: true, errormessage: "actualArrivalDate is not a valid date" });
    }
    if (actualDepartureDate && isNaN(new Date(actualDepartureDate).getTime())) {
        return next({ statusCode: 400, error: true, errormessage: "actualDepartureDate is not a valid date" });
    }

    // se ci sono entrambe, l'arrivo non può essere dopo la partenza
    if (actualArrivalDate && actualDepartureDate &&
        new Date(actualArrivalDate).getTime() > new Date(actualDepartureDate).getTime()) {
        return next({ statusCode: 400, error: true, errormessage: "actualArrivalDate cannot be after actualDepartureDate" });
    }

    // costruiamo l'oggetto di update solo con i campi forniti
    const update: any = { status: 'mobility_in_progress' };
    if (actualArrivalDate)   update.actualArrivalDate   = new Date(actualArrivalDate);
    if (actualDepartureDate) update.actualDepartureDate = new Date(actualDepartureDate);

    // la pratica deve esistere ed essere nello stato giusto, poi aggiorniamo
    mobilityApplication.getModel().findOneAndUpdate(
        {
            _id: applicationId,
            status: { $in: ['pre_departure_completed', 'mobility_in_progress'] }
        },
        update,
        { new: true, runValidators: true }
    )
    .populate('student', 'name surname mail studentID')
    .populate('coordinator', 'name surname mail department')
    .populate('hostInstitution')
    .then((updatedApplication) => {
        if (!updatedApplication) {
            return next({ statusCode: 400, error: true, errormessage: "Application not found or status does not allow date update" });
        }
        return res.status(200).json(updatedApplication);
    }).catch((reason) => {
        return next({ statusCode: 500, error: true, errormessage: "DB error: " + reason });
    });
});


// l'ufficio Overseas segna la fase pre-partenza come completata e cambia lo stato
router.patch('/:id/pre-departure', auth, ensureStaffRole,  (req: express.Request, res: express.Response, next: express.NextFunction) => {

    mobilityApplication.getModel().findOne({
        _id: req.params.id,
        status: 'learning_agreement_approved'
    }).then((application) => {

        if (!application) {
            return Promise.reject({
                statusCode: 404,
                errormessage: "Application not found or status does not allow pre-departure completion (expected 'learning_agreement_approved')"
            });
        }

        application.status = 'pre_departure_completed';
        application.preDepartureCompletedAt = new Date();
        application.preDepartureCompletedBy = new mongoose.Types.ObjectId(req.auth.id);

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
});


// solo l'ufficio Overseas chiude la pratica
router.patch('/:id/close', auth, ensureStaffRole, async (req, res, next) => {
    try {
        const appId = req.params.id;
        if (!appId)
             return next({ statusCode: 400, error: true, errormessage: "Application ID required" });

        const application = await mobilityApplication.getModel().findById(appId);
        if (!application) return next({ statusCode: 404, error: true, errormessage: "Application not found" });

        // la pratica deve essere nello stato giusto per essere chiusa
        if (application.status !== 'exam_recognition_completed') {
            return next({ statusCode: 400, error: true, errormessage: "Application must be in 'exam_recognition_completed' status to be closed" });
        }

        // il Transcript of Records deve essere stato caricato
        const hasToR = application.documentVersions.some(
            (d) => d.documentType === 'transcript_of_records'
        );
        if (!hasToR) {
            return next({ statusCode: 400, error: true, errormessage: "Transcript of Records must be uploaded before closing" });
        }

        // tutte le mappature esami devono essere approvate
        const allApproved = application.examMappings.every(
            (e) => e.recognitionDecision === 'approved'
        );
        if (!allApproved) {
            return next({ statusCode: 400, error: true, errormessage: "All exam mappings must be approved before closing" });
        }

        application.status = 'closed';
        application.closedAt = new Date();
        application.closedBy = new mongoose.Types.ObjectId(req.auth.id);

        await application.save();

        return res.status(200).json({ error: false, errormessage: '', application });

    } catch (err) {
        return next({ statusCode: 500, error: true, errormessage: "Internal server error" });
    }
});

// annulla una pratica.
// - overseas_staff: può annullare qualsiasi pratica non già chiusa/annullata.
// - lo studente proprietario: può annullare la sua pratica solo prima dell'inizio
//   della mobilità (created, waiting_for_la_approval, learning_agreement_approved).
// Il docente referente non può annullare le pratiche.
router.patch('/:id/cancel', auth, ensureAuthorized, async (req, res, next) => {
    try {
        const role = getRole(req);
        if (role === 'academic_coordinator') {
            return next({ statusCode: 403, error: true, errormessage: "Coordinators cannot cancel applications" });
        }

        const application = await mobilityApplication.getModel().findById(req.params.id);
        if (!application) return next({ statusCode: 404, error: true, errormessage: "Application not found" });

        if (application.status === 'closed' || application.status === 'canceled') {
            return next({ statusCode: 400, error: true, errormessage: `Application is already '${application.status}'` });
        }

        // lo studente può annullare solo prima che la mobilità inizi davvero
        const studentCancelableStatuses = ['created', 'waiting_for_la_approval', 'learning_agreement_approved'];
        if (role === 'student' && !studentCancelableStatuses.includes(application.status)) {
            return next({ statusCode: 400, error: true, errormessage: `A student cannot cancel an application in status '${application.status}'` });
        }

        application.status       = 'canceled';
        application.canceledAt   = new Date();
        application.canceledBy   = new mongoose.Types.ObjectId(req.auth.id);
        if (req.body && req.body.cancelReason) application.cancelReason = req.body.cancelReason;

        await application.save();

        return res.status(200).json({ error: false, errormessage: '', application });

    } catch (err) {
        return next({ statusCode: 500, error: true, errormessage: "Internal server error" });
    }
});

export default router;

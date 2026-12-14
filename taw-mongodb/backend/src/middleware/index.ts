import express from 'express';
import { expressjwt as jwt } from 'express-jwt';
import * as mobilityApplication from '../models/mobilityApplication';
import mongoose from 'mongoose';

// funzioni di middleware usate dalle rotte del server

// middleware di autenticazione JWT, da usare nelle rotte che richiedono il login
export const auth = jwt({
    secret: process.env.JWT_SECRET as string,
    algorithms: ["HS256"]
});

// restituisce il ruolo dell'utente autenticato
export function getRole(req: express.Request): string {
    return req.auth.role;
}

// consente l'accesso solo allo staff dell'ufficio Overseas
export function ensureStaffRole(req: express.Request, res: express.Response, next: express.NextFunction) {
    if (getRole(req) === "overseas_staff") return next();
    return next({ statusCode: 403, error: true, errormessage: "Forbidden: user is not a staff" });
}

// consente l'accesso solo ai docenti referenti
export function ensureCoordinatorRole(req: express.Request, res: express.Response, next: express.NextFunction) {
    if (getRole(req) === "academic_coordinator") return next();
    return next({ statusCode: 403, error: true, errormessage: "Forbidden: user is not a coordinator" });
}

// consente l'accesso solo agli studenti
export function ensureStudentRole(req: express.Request, res: express.Response, next: express.NextFunction) {
    if (getRole(req) === "student") return next();
    return next({ statusCode: 403, error: true, errormessage: "Forbidden: user is not a student" });
}


// verifica che l'utente sia autorizzato ad accedere alla pratica indicata nell'URL
export function ensureAuthorized(req: express.Request, res: express.Response, next: express.NextFunction) {

    // controlliamo che l'id nell'URL sia in un formato valido
    const id = req.params.id;
    if (!id || !mongoose.Types.ObjectId.isValid(id))
        return next({ statusCode: 400, error: true, errormessage: "Invalid application ID format" });


    // la pratica deve esistere e l'utente deve avere i permessi: lo staff vede tutto,
    // il docente solo le pratiche di cui è referente, lo studente solo le sue
    mobilityApplication.getModel().findById(req.params.id).then((document) => {
        if (!document) {
            return next({ statusCode: 404, error: true, errormessage: "Application not found" });
        }

        const role = getRole(req);

        if (role === 'overseas_staff') return next();
        if (role === 'academic_coordinator' && document.coordinator.equals(req.auth.id)) return next();
        if (role === 'student' && document.student.equals(req.auth.id)) return next();

        return next({ statusCode: 403, error: true, errormessage: "Forbidden: not authorized to access this application" });
    }).catch((reason) => {
        return next({ statusCode: 500, error: true, errormessage: "DB error: " + reason });
    });
}

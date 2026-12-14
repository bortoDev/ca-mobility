import express, { Router } from 'express';
import * as User from '../models/user';
import { auth, getRole } from '../middleware';

// rotte per la gestione degli utenti:
// GET /api/users/me        dati dell'utente loggato
// GET /api/users?role=XXX  lista utenti filtrata per ruolo

const router = Router();

// restituisce i dati dell'utente attualmente autenticato
router.get('/me', auth, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    // cerchiamo l'utente per id e restituiamo i dati (senza hash e sale)
    User.getModel().findById(req.auth.id)
        .select('-salt -digest') // non esponiamo hash e sale
        .then((user) => {
            if (!user) return Promise.reject({ statusCode: 404, errormessage: "User not found" });

            return res.status(200).json({
                error: false,
                errormessage: '',
                user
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


// restituisce la lista degli utenti, filtrabile per ruolo (se nel query string c'e' ?role=XXX)
router.get('/', auth, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    const { role } = req.query;

    // validiamo il filtro role, se presente
    const validRoles = ['student', 'academic_coordinator', 'overseas_staff'];
    if (role && !validRoles.includes(role as string)) {
        return next({ statusCode: 400, error: true, errormessage: "Invalid role filter" });
    }

    const filter = role ? { role } : {};

    // cerchiamo gli utenti, eventualmente filtrati per ruolo, e restituiamo la lista (senza hash e sale)
    User.getModel().find(filter)
        .select('name surname mail role department')
        .then((users) => {
            return res.status(200).json({
                error: false,
                errormessage: '',
                users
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

export default router;

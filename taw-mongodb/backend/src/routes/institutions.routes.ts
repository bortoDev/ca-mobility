import express, { Router } from 'express';
import colors = require('colors');
import * as hostInstitution from '../models/hostInstitution';
import * as mobilityApplication from '../models/mobilityApplication';
import { auth, getRole, ensureStaffRole, ensureAuthorized } from '../middleware';
colors.enabled = true;

// rotte per le sedi ospitanti:
// GET    /api/institutions              lista sedi (tutti)
// GET    /api/institutions?country=XXX  lista filtrata per paese (tutti)
// POST   /api/institutions              crea nuova sede (overseas_staff)
// DELETE /api/institutions/:id          elimina sede (overseas_staff)

const router = Router();

// restituisce la lista delle sedi ospitanti (filtrabile per paese con il query param "country")
router.get('/', auth, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    // se è presente il query param "country" filtriamo per paese
    let filter = {};
    if (req.query.country) {
        filter = { country: req.query.country };
    }

    console.log("Using filter: " + JSON.stringify(filter));
    console.log(" Using query: " + JSON.stringify(req.query));

    let country = req.query.country;

    // restituiamo la lista delle sedi, eventualmente filtrata per paese
    hostInstitution.getModel().find(filter).then( (documents) => {
        return res.status(200).json( documents );
    }).catch( (reason) => {
        return next({ statusCode:404, error: true, errormessage: "DB error: "+reason });
    });
});

// crea una nuova sede ospitante (solo overseas_staff)
router.post('/', auth, ensureStaffRole, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    const { name, country, city, website } = req.body;

    // i campi obbligatori devono essere presenti
    if (!name || !country || !city) {
        return next({ statusCode: 400, error: true, errormessage: "missing required fields: name, country, city" });
    }

    // creiamo la nuova sede con i dati forniti
    const newInstitution = hostInstitution.newHostInstitution({ name, country, city, website });

    // salviamo la nuova sede nel database
    newInstitution.save().then((saved) => {
        return res.status(201).json(saved);
    }).catch((reason) => {
        return next({ statusCode: 500, error: true, errormessage: "DB error: " + reason });
    });
});

// elimina una sede ospitante (solo overseas_staff)
router.delete('/:id', auth, ensureStaffRole, (req: express.Request, res: express.Response, next: express.NextFunction) => {

    const { id } = req.params;

    // non eliminiamo una sede ancora usata da qualche pratica: cancellarla lascerebbe
    // riferimenti orfani nelle pratiche esistenti. Se è referenziata blocchiamo con un 409.
    mobilityApplication.getModel().countDocuments({ hostInstitution: id }).then((used) => {
        if (used > 0) {
            return next({ statusCode: 409, error: true,
                errormessage: `Impossibile eliminare la sede: ci sono ancora ${used} pratiche associate a questa sede.` });
        }

        // nessuna pratica la usa: possiamo eliminarla
        return hostInstitution.getModel().findByIdAndDelete(id).then((deleted) => {
            if (!deleted) {
                return next({ statusCode: 404, error: true, errormessage: "Institution not found" });
            }
            return res.status(200).json(deleted);
        });
    }).catch((reason) => {
        return next({ statusCode: 500, error: true, errormessage: "DB error: " + reason });
    });
});


export default router;

import express, { Router } from 'express';
import passport = require('passport');
import passportHTTP = require('passport-http');
import jsonwebtoken = require('jsonwebtoken');
import colors = require('colors');
import user = require('../models/user');
colors.enabled = true;

// rotte di autenticazione:
// GET  /api/        info sull'API e sugli endpoint disponibili
// POST /api/login   login, restituisce il token JWT se le credenziali sono corrette

const router = Router();

// configurazione dell'HTTP Basic Authentication tramite Passport
passport.use(new passportHTTP.BasicStrategy(
    function(mail, password, done) {
        // togliamo eventuali spazi iniziali/finali nelle credenziali
        mail = (mail || "").trim();
        password = (password || "").trim();

        console.log("New login attempt from ".green + mail);

        user.getModel().findOne({ mail: mail }).then((foundUser) => {

            if (!foundUser) {
                return done({ statusCode: 401, error: true, errormessage: "Invalid mail" });
            }

            if (foundUser.validatePassword(password)) {
                return done(null, foundUser);
            }

            return done({ statusCode: 401, error: true, errormessage: "Invalid password" });

        }).catch((err) => {
            return done({ statusCode: 500, error: true, errormessage: err });
        });
    }
));

// informazioni di base sull'API e gli endpoint disponibili
router.get('/', (req: express.Request, res: express.Response) => {
    res.status(200).json({
        api_version: "1.0",
        auth: "JWT Bearer token (obtained via POST /api/login with HTTP Basic auth)",
        endpoints: [
            "POST   /api/login",
            "GET    /api/users/me",
            "GET    /api/users?role=",
            "GET    /api/institutions?country=",
            "POST   /api/institutions",
            "DELETE /api/institutions/:id",
            "GET    /api/applications",
            "POST   /api/applications",
            "GET    /api/applications/:id",
            "GET    /api/applications/:id/documents",
            "PATCH  /api/applications/:id/dates",
            "PATCH  /api/applications/:id/pre-departure",
            "PATCH  /api/applications/:id/close",
            "PATCH  /api/applications/:id/cancel",
            "GET    /api/applications/:id/learning_agreement",
            "POST   /api/applications/:id/learning_agreement",
            "PATCH  /api/applications/:id/learning_agreement/review",
            "GET    /api/applications/:id/learning_agreement/modifications",
            "POST   /api/applications/:id/learning_agreement/modifications",
            "PATCH  /api/applications/:id/learning_agreement/modifications/:modId/review",
            "GET    /api/applications/:id/transcript",
            "POST   /api/applications/:id/transcript",
            "GET    /api/applications/:id/exams",
            "POST   /api/applications/:id/exams",
            "PATCH  /api/applications/:id/exams/:examId",
            "DELETE /api/applications/:id/exams/:examId",
            "PATCH  /api/applications/:id/exams/:examId/grade",
            "PATCH  /api/applications/:id/exams/:examId/approve"
        ]
    });
});

// endpoint di login, restituisce un token JWT se le credenziali sono corrette
router.post('/login', passport.authenticate('basic', { session: false }), (req: express.Request, res: express.Response, next: express.NextFunction) => {

    if (!req.user) {
        return res.status(500).json({ statusCode: 500, error: true, errormessage: "Login error" });
    }

    let tokendata = {
        mail: req.user.mail,
        role: req.user.role,
        id:   req.user.id
    };

    console.log("Login granted. Generating token for: ".green + req.user.mail);

    const token_signed = jsonwebtoken.sign(
        tokendata,
        String(process.env.JWT_SECRET),
        { expiresIn: '3h' }
    );

    return res.status(200).json({ error: false, errormessage: "", token: token_signed });
});

export default router;

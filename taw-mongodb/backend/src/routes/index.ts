import { Application } from 'express';

// import di tutti i moduli delle rotte
import authRoutes        from './auth.routes';
import applicationRoutes from './application.routes';
import laRoutes          from './learningAgreement.routes';
import transcriptRoutes  from './transcript.routes';
import institutionRoutes  from './institutions.routes';
import examRoutes from './exams.routes';
import userRoutes from './users.routes';

// registra tutte le rotte nell'app express
export function registerRoutes(app: Application): void {

    // autenticazione
    // GET  /api/         info sull'API
    // POST /api/login    login
    app.use('/api', authRoutes);

    // pratiche di mobilità
    // GET   /api/applications              lista (filtrata per ruolo)
    // GET   /api/applications/:id          dettaglio (utenti autorizzati)
    // POST  /api/applications              crea nuova pratica (studente)
    // PATCH /api/applications/:id/dates    aggiorna date arrivo/partenza (studente)
    // PATCH /api/applications/:id/pre-departure  pre-partenza completata (overseas_staff)
    // PATCH /api/applications/:id/close    chiude la pratica (overseas_staff)
    // PATCH /api/applications/:id/cancel   annulla la pratica (studente proprietario / overseas_staff)
    app.use('/api/applications', applicationRoutes);

    // learning agreement
    // GET   /api/applications/:id/learning_agreement          visualizza LA (tutti)
    // POST  /api/applications/:id/learning_agreement          upload LA (studente)
    // PATCH /api/applications/:id/learning_agreement/review   revisione del LA (referente)
    //
    // modifiche al LA durante la mobilità (Step 2):
    // GET   /api/applications/:id/learning_agreement/modifications                 lista proposte
    // POST  /api/applications/:id/learning_agreement/modifications                 proponi modifica (studente, con nuovo LA)
    // PATCH /api/applications/:id/learning_agreement/modifications/:modId/review   approva/rifiuta (referente)
    app.use('/api/applications/:id/learning_agreement', laRoutes);


    // transcript of records
    // POST  /api/applications/:id/transcript                  upload ToR (studente)
    // GET   /api/applications/:id/transcript                  visualizza ToR (tutti)
    app.use('/api/applications/:id/transcript', transcriptRoutes);

    // sedi ospitanti
    // GET    /api/institutions              lista sedi (tutti)
    // GET    /api/institutions?country=XXX  lista filtrata per paese (tutti)
    // POST   /api/institutions              crea nuova sede (overseas_staff)
    // DELETE /api/institutions/:id          elimina sede (overseas_staff)
    app.use('/api/institutions', institutionRoutes);

    // mappatura esami
    // GET    /api/applications/:id/exams              lista esami
    // POST   /api/applications/:id/exams              aggiunge un esame (created/waiting_for_la_approval)
    // PATCH  /api/applications/:id/exams/:examId      modifica un esame (created/waiting_for_la_approval)
    // DELETE /api/applications/:id/exams/:examId      elimina un esame (created/waiting_for_la_approval)
    // PATCH  /api/applications/:id/exams/:examId/grade   aggiorna voto e data (studente)
    // PATCH  /api/applications/:id/exams/:examId/approve approva/rifiuta il riconoscimento (referente)
    app.use('/api/applications/:id/exams', examRoutes);



    // utenti
    // GET /api/users/me          dati dell'utente loggato
    // GET /api/users?role=XXX    lista utenti filtrata per ruolo
    app.use('/api/users', userRoutes);
}

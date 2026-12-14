/// <reference types="node" />

/*
 * Suite di test end-to-end per il backend Overseas Mobility di Ca' Foscari.
 *
 * Usa l'API esattamente come fa il frontend Angular: richieste HTTP reali, auth JWT,
 * upload di file multipart, l'intero ciclo di vita della mobilità, controllo degli
 * accessi per ruolo e tutti i percorsi di errore.
 *
 * Nessuna dipendenza esterna: punta a un server GIÀ IN ESECUZIONE.
 *
 *   Terminale 1:   npm start                 (oppure: npx tsx src/ca-mobility.ts)
 *   Terminale 2:   npm run test:e2e          (script: "tsx --test src/tests/e2e.test.ts")
 *
 * Di default usa http://localhost:8080; si può cambiare con E2E_BASE_URL.
 *
 * Note:
 * - Nessun framework di test esterno: solo il runner integrato di Node (node:test)
 *   + node:assert + fetch/FormData/Blob nativi.
 * - Con "types": [] nel tsconfig la reference tripla-slash qui sopra serve perché
 *   i global di Node (process, Buffer, ...) siano disponibili.
 * - I test creano le proprie pratiche e non assumono mai totali esatti, quindi si
 *   possono eseguire più volte. Conviene puntare E2E_BASE_URL a un database di prova.
 */

import { test, before } from 'node:test';
import assert from 'node:assert/strict';

// configurazione
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:8080';

// credenziali di seed (create da SeedDb al primo avvio)
const CRED = {
    staff:    { mail: 'roberto.ferrari@unive.it',     pwd: 'staff123' },
    coord1:   { mail: 'elena.martinelli@unive.it',    pwd: 'coord123' },
    coord2:   { mail: 'paolo.colombo@unive.it',       pwd: 'coord123' },
    student1: { mail: 'mario.rossi@stud.unive.it',    pwd: 'student123' },
    student2: { mail: 'giulia.bianchi@stud.unive.it', pwd: 'student123' },
};

// piccolo helper HTTP
type ApiResult = { status: number; body: any };

async function api(
    method: string,
    pathname: string,
    opts: { token?: string; json?: unknown; form?: FormData } = {}
): Promise<ApiResult> {
    const headers: Record<string, string> = {};
    if (opts.token) headers['Authorization'] = 'Bearer ' + opts.token;

    const init: RequestInit = { method, headers };
    if (opts.json !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(opts.json);
    } else if (opts.form) {
        init.body = opts.form; // fetch imposta da solo il boundary del multipart
    }

    const res = await fetch(BASE + pathname, init);
    const ct = res.headers.get('content-type') ?? '';
    const parsed = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, body: parsed };
}

async function login(mail: string, pwd: string): Promise<string> {
    const res = await fetch(BASE + '/api/login', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from(`${mail}:${pwd}`).toString('base64') },
    });
    const j = await res.json();
    return j.token as string;
}

function pdf(name = 'doc.pdf'): FormData {
    const fd = new FormData();
    const blob = new Blob([Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')], {
        type: 'application/pdf',
    });
    fd.append('file', blob, name);
    return fd;
}

function notPdf(): FormData {
    const fd = new FormData();
    fd.append('file', new Blob([Buffer.from('hello')], { type: 'text/plain' }), 'note.txt');
    return fd;
}

// stato condiviso popolato in before()
const T = { staff: '', coord1: '', coord2: '', student1: '', student2: '' }; // ruolo -> token
let student1Id = '';
let coord1Id = '';
let hostId = '';

// helper: costruisce il payload di una mappatura esame
function mapping(code = 'F1') {
    return {
        foreingCourseCode: code,
        foreingCourseTitle: 'Foreign ' + code,
        foreingCourseCredits: 6,
        homeCourseCode: 'H' + code,
        homeCourseTitle: 'Home ' + code,
        homeCourseCredits: 6,
    };
}

// helper: crea una pratica di student1, referente coord1.
// Per come è fatta l'app la mappatura esami NON fa parte della creazione: prima si crea
// la pratica, poi si aggiunge la mappatura tramite POST /exams.
async function createApp(mappings = [mapping()]): Promise<{ appId: string; examId: string }> {
    // 1) creiamo la pratica (senza mappatura alla creazione)
    const r = await api('POST', '/api/applications', {
        token: T.student1,
        json: {
            coordinator: coord1Id,
            hostInstitution: hostId,
            academicYear: '2025/2026',
            mobilityPeriod: 'first_semester',
        },
    });
    assert.equal(r.status, 201, 'createApp should return 201, got ' + r.status);
    const appId = r.body.id;

    // 2) aggiungiamo la/le mappature esami tramite l'endpoint dedicato
    let examId = '';
    for (const m of mappings) {
        const e = await api('POST', `/api/applications/${appId}/exams`, { token: T.student1, json: m });
        assert.equal(e.status, 200, 'add exam should return 200, got ' + e.status);
        if (!examId) examId = e.body.examMappings[0]._id;
    }
    return { appId, examId };
}

// helper: porta una pratica nuova fino a mobility_in_progress
async function driveToMobility(): Promise<{ appId: string; examId: string }> {
    const { appId, examId } = await createApp();
    await api('POST', `/api/applications/${appId}/learning_agreement`, { token: T.student1, form: pdf() });
    await api('PATCH', `/api/applications/${appId}/exams/${examId}/approve`, {
        token: T.coord1, json: { recognitionDecision: 'approved' },
    });
    await api('PATCH', `/api/applications/${appId}/learning_agreement/review`, {
        token: T.coord1, json: { decision: 'approved' },
    });
    await api('PATCH', `/api/applications/${appId}/pre-departure`, { token: T.staff });
    await api('PATCH', `/api/applications/${appId}/dates`, {
        token: T.student1, json: { actualArrivalDate: '2026-02-01' },
    });
    return { appId, examId };
}

// setup: verifichiamo che il server sia raggiungibile, poi facciamo il login
before(async () => {
    // se il server non è attivo, falliamo subito con un messaggio chiaro
    try {
        const ping = await fetch(BASE + '/api/');
        assert.ok(ping.ok, 'server responded with ' + ping.status);
    } catch {
        throw new Error(
            `Cannot reach the backend at ${BASE}.\n` +
            `Start it first (in another terminal):  npm start\n` +
            `or point the tests elsewhere:           E2E_BASE_URL=<url> npm run test:e2e`
        );
    }

    // login di tutti i ruoli una volta sola
    T.staff = await login(CRED.staff.mail, CRED.staff.pwd);
    T.coord1 = await login(CRED.coord1.mail, CRED.coord1.pwd);
    T.coord2 = await login(CRED.coord2.mail, CRED.coord2.pwd);
    T.student1 = await login(CRED.student1.mail, CRED.student1.pwd);
    T.student2 = await login(CRED.student2.mail, CRED.student2.pwd);

    assert.ok(T.student1 && T.coord1 && T.staff,
        'login failed - is the seed data present in the target database?');

    const me = await api('GET', '/api/users/me', { token: T.student1 });
    student1Id = me.body.user._id;

    const coords = await api('GET', '/api/users?role=academic_coordinator', { token: T.student1 });
    coord1Id = coords.body.users.find((c: any) => c.mail === CRED.coord1.mail)._id;

    const insts = await api('GET', '/api/institutions', { token: T.student1 });
    hostId = insts.body[0]._id;
});

// 1. AUTENTICAZIONE
test('auth: every seeded role can log in and receives a JWT', () => {
    for (const tok of [T.staff, T.coord1, T.coord2, T.student1, T.student2]) {
        assert.ok(typeof tok === 'string' && tok.length > 0);
    }
});

test('auth: wrong password is rejected with 401', async () => {
    const r = await api('POST', '/api/login'); // anche l'assenza totale di credenziali è gestita da passport
    assert.ok(r.status === 401 || r.status === 400);
    const r2 = await fetch(BASE + '/api/login', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from('mario.rossi@stud.unive.it:nope').toString('base64') },
    });
    assert.equal(r2.status, 401);
});

test('auth: unknown email is rejected with 401', async () => {
    const r = await fetch(BASE + '/api/login', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from('ghost@unive.it:whatever').toString('base64') },
    });
    assert.equal(r.status, 401);
});

test('auth: protected route without token returns 401', async () => {
    const r = await api('GET', '/api/applications');
    assert.equal(r.status, 401);
});

test('auth: protected route with malformed token returns 401', async () => {
    const r = await api('GET', '/api/applications', { token: 'not-a-real-jwt' });
    assert.equal(r.status, 401);
});

test('auth: public API info endpoint is reachable without token', async () => {
    const r = await api('GET', '/api/');
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body.endpoints));
});

test('users: /me returns the caller without salt/digest', async () => {
    const r = await api('GET', '/api/users/me', { token: T.student1 });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.mail, CRED.student1.mail);
    assert.equal(r.body.user.salt, undefined);
    assert.equal(r.body.user.digest, undefined);
});

// 2. SEDI OSPITANTI
test('institutions: any authenticated user can list them', async () => {
    const r = await api('GET', '/api/institutions', { token: T.student1 });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.body) && r.body.length >= 5);
    assert.ok(r.body[0].name && r.body[0].country && r.body[0].city);
});

test('institutions: filtering by country works', async () => {
    const r = await api('GET', '/api/institutions?country=Germany', { token: T.student1 });
    assert.equal(r.status, 200);
    assert.ok(r.body.every((i: any) => i.country === 'Germany'));
});

test('institutions: only staff can create (student forbidden)', async () => {
    const denied = await api('POST', '/api/institutions', {
        token: T.student1, json: { name: 'Hack U', country: 'X', city: 'Y' },
    });
    assert.equal(denied.status, 403);
});

test('institutions: staff can create and missing fields are rejected', async () => {
    const bad = await api('POST', '/api/institutions', { token: T.staff, json: { name: 'Incomplete U' } });
    assert.equal(bad.status, 400);

    const ok = await api('POST', '/api/institutions', {
        token: T.staff, json: { name: 'Test University ' + Date.now(), country: 'Italy', city: 'Venice' },
    });
    assert.equal(ok.status, 201);

    const del = await api('DELETE', `/api/institutions/${ok.body._id}`, { token: T.staff });
    assert.equal(del.status, 200);
});

test('institutions: deleting a non-existent institution returns 404', async () => {
    const r = await api('DELETE', '/api/institutions/64b7f9e2c1a2b3d4e5f60718', { token: T.staff });
    assert.equal(r.status, 404);
});

// 3. UTENTI
test('users: list filtered by role returns only that role', async () => {
    const r = await api('GET', '/api/users?role=student', { token: T.staff });
    assert.equal(r.status, 200);
    assert.ok(r.body.users.length >= 1 && r.body.users.every((u: any) => u.role === 'student'));
});

test('users: an invalid role filter is rejected with 400', async () => {
    const r = await api('GET', '/api/users?role=wizard', { token: T.staff });
    assert.equal(r.status, 400);
});

// 4. CREAZIONE E VALIDAZIONE DELLE PRATICHE
test('create: a valid application is created in status "created" (no mapping yet)', async () => {
    const r = await api('POST', '/api/applications', {
        token: T.student1,
        json: { coordinator: coord1Id, hostInstitution: hostId, academicYear: '2025/2026', mobilityPeriod: 'full_year' },
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.application.status, 'created');
    // la mappatura esami si costruisce dopo via POST /exams, quindi parte vuota
    assert.deepEqual(r.body.application.examMappings, []);
});

test('create: missing required fields are rejected with 400', async () => {
    const r = await api('POST', '/api/applications', { token: T.student1, json: { academicYear: '2025/2026' } });
    assert.equal(r.status, 400);
});

test('create: invalid mobilityPeriod is rejected with 400', async () => {
    const r = await api('POST', '/api/applications', {
        token: T.student1, json: { coordinator: coord1Id, hostInstitution: hostId, academicYear: '2025/2026', mobilityPeriod: 'summer' },
    });
    assert.equal(r.status, 400);
});

test('create: a referent that is not a coordinator is rejected', async () => {
    const r = await api('POST', '/api/applications', {
        token: T.student1, json: { coordinator: student1Id, hostInstitution: hostId, academicYear: '2025/2026', mobilityPeriod: 'first_semester' },
    });
    assert.equal(r.status, 400);
});

test('create: a non-existent host institution is rejected', async () => {
    const r = await api('POST', '/api/applications', {
        token: T.student1, json: { coordinator: coord1Id, hostInstitution: '64b7f9e2c1a2b3d4e5f60718', academicYear: '2025/2026', mobilityPeriod: 'first_semester' },
    });
    assert.equal(r.status, 400);
});

test('create: an application is created without mappings, then the mapping is added via /exams', async () => {
    // la creazione non include nessuna mappatura...
    const r = await api('POST', '/api/applications', {
        token: T.student1, json: { coordinator: coord1Id, hostInstitution: hostId, academicYear: '2025/2026', mobilityPeriod: 'first_semester' },
    });
    assert.equal(r.status, 201);
    assert.deepEqual(r.body.application.examMappings, []);

    // ...e lo studente la aggiunge dopo tramite l'endpoint dedicato
    const e = await api('POST', `/api/applications/${r.body.id}/exams`, { token: T.student1, json: mapping('ADDED') });
    assert.equal(e.status, 200);
    assert.equal(e.body.examMappings.length, 1);
    assert.equal(e.body.examMappings[0].recognitionDecision, 'pending');
});

test('exams: an incomplete exam mapping is rejected when added', async () => {
    const c = await api('POST', '/api/applications', {
        token: T.student1, json: { coordinator: coord1Id, hostInstitution: hostId, academicYear: '2025/2026', mobilityPeriod: 'first_semester' },
    });
    assert.equal(c.status, 201);
    // una mappatura compilata a meta' deve essere rifiutata dall'endpoint /exams
    const e = await api('POST', `/api/applications/${c.body.id}/exams`, { token: T.student1, json: { foreingCourseCode: 'X' } });
    assert.equal(e.status, 400);
});

test('create: staff and coordinators cannot create applications', async () => {
    const a = await api('POST', '/api/applications', { token: T.staff, json: { coordinator: coord1Id, hostInstitution: hostId, academicYear: '2025/2026', mobilityPeriod: 'first_semester' } });
    const b = await api('POST', '/api/applications', { token: T.coord1, json: { coordinator: coord1Id, hostInstitution: hostId, academicYear: '2025/2026', mobilityPeriod: 'first_semester' } });
    assert.equal(a.status, 403);
    assert.equal(b.status, 403);
});

// 5. CONTROLLO ACCESSI PER RUOLO (visibilita')
test('rbac: a student only sees their own applications', async () => {
    const r = await api('GET', '/api/applications', { token: T.student1 });
    assert.equal(r.status, 200);
    assert.ok(r.body.every((a: any) => a.student._id === student1Id));
});

test('rbac: a coordinator only sees applications they are referent of', async () => {
    const r = await api('GET', '/api/applications', { token: T.coord1 });
    assert.equal(r.status, 200);
    assert.ok(r.body.every((a: any) => a.coordinator._id === coord1Id));
});

test('rbac: staff sees applications of different students', async () => {
    // creiamo una pratica per una seconda studentessa, così ci sono proprietari diversi
    const other = await api('POST', '/api/applications', {
        token: T.student2,
        json: { coordinator: coord1Id, hostInstitution: hostId, academicYear: '2025/2026', mobilityPeriod: 'first_semester' },
    });
    assert.equal(other.status, 201);

    const r = await api('GET', '/api/applications', { token: T.staff });
    assert.equal(r.status, 200);
    const owners = new Set(r.body.map((a: any) => a.student._id));
    assert.ok(owners.size >= 2, 'staff should see apps from multiple students');
});

test('rbac: a foreign student cannot read another student application', async () => {
    const { appId } = await createApp();
    const r = await api('GET', `/api/applications/${appId}`, { token: T.student2 });
    assert.ok(r.status === 403 || r.status === 404);
});

test('rbac: a non-referent coordinator cannot read the application', async () => {
    const { appId } = await createApp();
    const r = await api('GET', `/api/applications/${appId}`, { token: T.coord2 });
    assert.ok(r.status === 403 || r.status === 404);
});

test('rbac: an invalid id format returns 400, a missing one returns 404', async () => {
    const bad = await api('GET', '/api/applications/not-an-id', { token: T.staff });
    assert.equal(bad.status, 400);
    const missing = await api('GET', '/api/applications/64b7f9e2c1a2b3d4e5f60718', { token: T.staff });
    assert.equal(missing.status, 404);
});

// 6. CICLO DI VITA COMPLETO (percorso felice)
test('lifecycle: complete flow created -> closed with all guards', async () => {
    const { appId, examId } = await createApp();

    // upload del LA
    let r = await api('POST', `/api/applications/${appId}/learning_agreement`, { token: T.student1, form: pdf('la.pdf') });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'waiting_for_la_approval');

    // uno studente non può approvare il riconoscimento di un esame
    r = await api('PATCH', `/api/applications/${appId}/exams/${examId}/approve`, { token: T.student1, json: { recognitionDecision: 'approved' } });
    assert.equal(r.status, 403);

    // il referente approva la mappatura (pre-partenza) -> ancora in attesa (LA non ancora approvato)
    r = await api('PATCH', `/api/applications/${appId}/exams/${examId}/approve`, { token: T.coord1, json: { recognitionDecision: 'approved' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.applicationStatus, 'waiting_for_la_approval');

    // il referente approva il LA -> learning_agreement_approved (entrambe le condizioni soddisfatte)
    r = await api('PATCH', `/api/applications/${appId}/learning_agreement/review`, { token: T.coord1, json: { decision: 'approved' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'learning_agreement_approved');

    // uno studente non può completare la fase pre-partenza
    r = await api('PATCH', `/api/applications/${appId}/pre-departure`, { token: T.student1 });
    assert.equal(r.status, 403);

    // lo staff completa la pre-partenza
    r = await api('PATCH', `/api/applications/${appId}/pre-departure`, { token: T.staff });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'pre_departure_completed');

    // lo studente registra le date effettive -> mobility_in_progress
    r = await api('PATCH', `/api/applications/${appId}/dates`, { token: T.student1, json: { actualArrivalDate: '2026-02-01', actualDepartureDate: '2026-07-01' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.status, 'mobility_in_progress');

    // lo studente carica il Transcript of Records -> under_exam_recognition + riconoscimento azzerato
    r = await api('POST', `/api/applications/${appId}/transcript`, { token: T.student1, form: pdf('tor.pdf') });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'under_exam_recognition');
    assert.equal(r.body.application.examMappings[0].recognitionDecision, 'pending');

    // il referente non può approvare il riconoscimento prima che il voto sia inserito
    r = await api('PATCH', `/api/applications/${appId}/exams/${examId}/approve`, { token: T.coord1, json: { recognitionDecision: 'approved' } });
    assert.equal(r.status, 400);

    // lo studente registra il voto preso all'estero
    r = await api('PATCH', `/api/applications/${appId}/exams/${examId}/grade`, { token: T.student1, json: { gradeObtained: '28', examDate: '2026-06-01' } });
    assert.equal(r.status, 200);

    // il referente approva il riconoscimento -> exam_recognition_completed
    r = await api('PATCH', `/api/applications/${appId}/exams/${examId}/approve`, { token: T.coord1, json: { recognitionDecision: 'approved', recognitionNote: 'Riconosciuto' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.applicationStatus, 'exam_recognition_completed');

    // lo staff chiude la pratica
    r = await api('PATCH', `/api/applications/${appId}/close`, { token: T.staff });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'closed');

    // lo storico documenti espone sia il LA sia il ToR
    r = await api('GET', `/api/applications/${appId}/documents`, { token: T.staff });
    assert.equal(r.status, 200);
    const types = r.body.documents.map((d: any) => d.documentType);
    assert.ok(types.includes('learning_agreement') && types.includes('transcript_of_records'));
});

test('lifecycle: closing too early is rejected', async () => {
    const { appId } = await createApp();
    const r = await api('PATCH', `/api/applications/${appId}/close`, { token: T.staff });
    assert.equal(r.status, 400);
});

// 7. RIFIUTO DEL LEARNING AGREEMENT
test('LA review: rejection requires a motivation and sends the app back to "created"', async () => {
    const { appId } = await createApp();
    await api('POST', `/api/applications/${appId}/learning_agreement`, { token: T.student1, form: pdf('la.pdf') });

    // rifiuto senza motivazione -> 400
    let r = await api('PATCH', `/api/applications/${appId}/learning_agreement/review`, { token: T.coord1, json: { decision: 'rejected' } });
    assert.equal(r.status, 400);

    // rifiuto con motivazione -> torna a created
    r = await api('PATCH', `/api/applications/${appId}/learning_agreement/review`, { token: T.coord1, json: { decision: 'rejected', motivation: 'Mappatura incompleta' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'created');

    // lo studente può ricaricare un nuovo LA
    r = await api('POST', `/api/applications/${appId}/learning_agreement`, { token: T.student1, form: pdf('la_v2.pdf') });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'waiting_for_la_approval');
});

test('LA review: a non-referent coordinator cannot review the LA', async () => {
    const { appId } = await createApp();
    await api('POST', `/api/applications/${appId}/learning_agreement`, { token: T.student1, form: pdf() });
    const r = await api('PATCH', `/api/applications/${appId}/learning_agreement/review`, { token: T.coord2, json: { decision: 'approved' } });
    assert.ok(r.status === 403 || r.status === 404);
});

// 8. FLUSSO DI MODIFICA DURANTE LA MOBILITA'
test('modification: rejecting a proposal restores the original mapping and LA', async () => {
    const { appId } = await driveToMobility();

    const before = await api('GET', `/api/applications/${appId}/documents`, { token: T.student1 });
    const laBefore = before.body.documents.filter((d: any) => d.documentType === 'learning_agreement').length;

    // proponiamo una modifica: nuovo LA + una mappatura diversa
    const fd = pdf('la_mod.pdf');
    fd.append('description', 'Sostituzione esame');
    fd.append('examMappings', JSON.stringify([mapping('NEW')]));
    let r = await api('POST', `/api/applications/${appId}/learning_agreement/modifications`, { token: T.student1, form: fd });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.examMappings[0].foreingCourseCode, 'NEW');
    const modId = r.body.application.laModifications.at(-1)._id;

    // uno studente non può revisionare una modifica
    r = await api('PATCH', `/api/applications/${appId}/learning_agreement/modifications/${modId}/review`, { token: T.student1, json: { decision: 'approved' } });
    assert.equal(r.status, 403);

    // il referente rifiuta -> mappatura originale ripristinata, versione LA extra rimossa
    r = await api('PATCH', `/api/applications/${appId}/learning_agreement/modifications/${modId}/review`, { token: T.coord1, json: { decision: 'rejected', motivation: 'Non equivalente' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.examMappings.length, 1);
    assert.equal(r.body.application.examMappings[0].foreingCourseCode, 'F1');

    const after = await api('GET', `/api/applications/${appId}/documents`, { token: T.student1 });
    const laAfter = after.body.documents.filter((d: any) => d.documentType === 'learning_agreement').length;
    assert.equal(laAfter, laBefore, 'the LA uploaded with the rejected proposal must be removed');
});

test('modification: approving a proposal keeps the new mapping', async () => {
    const { appId } = await driveToMobility();

    const fd = pdf('la_mod.pdf');
    fd.append('description', 'Aggiunta esame');
    fd.append('examMappings', JSON.stringify([mapping('KEEP')]));
    let r = await api('POST', `/api/applications/${appId}/learning_agreement/modifications`, { token: T.student1, form: fd });
    assert.equal(r.status, 200);
    const modId = r.body.application.laModifications.at(-1)._id;

    r = await api('PATCH', `/api/applications/${appId}/learning_agreement/modifications/${modId}/review`, { token: T.coord1, json: { decision: 'approved' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.examMappings[0].foreingCourseCode, 'KEEP');
    assert.equal(r.body.application.laModifications.at(-1).status, 'approved');
});

test('modification: cannot be proposed outside the mobility period', async () => {
    const { appId } = await createApp(); // ancora in "created"
    const fd = pdf();
    fd.append('description', 'Troppo presto');
    fd.append('examMappings', JSON.stringify([mapping('EARLY')]));
    const r = await api('POST', `/api/applications/${appId}/learning_agreement/modifications`, { token: T.student1, form: fd });
    assert.equal(r.status, 400);
});

// 9. ANNULLAMENTO
test('cancel: a student can cancel their own application before departure', async () => {
    const { appId } = await createApp();
    const r = await api('PATCH', `/api/applications/${appId}/cancel`, { token: T.student1, json: { cancelReason: 'Cambio piani' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'canceled');
});

test('cancel: a coordinator cannot cancel applications', async () => {
    const { appId } = await createApp();
    const r = await api('PATCH', `/api/applications/${appId}/cancel`, { token: T.coord1 });
    assert.equal(r.status, 403);
});

test('cancel: a student cannot cancel once mobility is in progress', async () => {
    const { appId } = await driveToMobility();
    const r = await api('PATCH', `/api/applications/${appId}/cancel`, { token: T.student1 });
    assert.equal(r.status, 400);
});

test('cancel: staff can cancel an in-progress application', async () => {
    const { appId } = await driveToMobility();
    const r = await api('PATCH', `/api/applications/${appId}/cancel`, { token: T.staff, json: { cancelReason: 'Ritiro dello studente' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.application.status, 'canceled');
});

// 10. GESTIONE ERRORI E VALIDAZIONE DEGLI UPLOAD
test('errors: an unknown endpoint returns 404', async () => {
    const r = await api('GET', '/api/this-does-not-exist', { token: T.staff });
    assert.equal(r.status, 404);
});

test('errors: uploading a non-PDF Learning Agreement returns 400', async () => {
    const { appId } = await createApp();
    const r = await api('POST', `/api/applications/${appId}/learning_agreement`, { token: T.student1, form: notPdf() });
    assert.equal(r.status, 400);
});

test('errors: uploading a non-PDF Transcript returns 400', async () => {
    const { appId } = await driveToMobility();
    const r = await api('POST', `/api/applications/${appId}/transcript`, { token: T.student1, form: notPdf() });
    assert.equal(r.status, 400);
});

test('errors: exam endpoints validate the decision value', async () => {
    const { appId } = await createApp();
    await api('POST', `/api/applications/${appId}/learning_agreement`, { token: T.student1, form: pdf() });
    const exams = await api('GET', `/api/applications/${appId}/exams`, { token: T.coord1 });
    const examId = exams.body.examMappings[0]._id;
    const r = await api('PATCH', `/api/applications/${appId}/exams/${examId}/approve`, { token: T.coord1, json: { recognitionDecision: 'maybe' } });
    assert.equal(r.status, 400);
});

import mongoose = require('mongoose');
import fs = require('fs');
import * as hostInstitutionModel from './models/hostInstitution';
import * as mobilityApplicationModel from './models/mobilityApplication';
import * as userModel from './models/user';

// Popolamento del database con i dati di test.
//
// L'obiettivo è poter mostrare TUTTO il funzionamento all'esame usando solo i tre
// account demo stampati nella pagina di login (uno studente, un referente, un membro
// dello staff). Per questo le 14 pratiche "principali" appartengono allo studente demo
// (Mario Rossi) e hanno come referente la coordinatrice demo (Elena Martinelli): così
// Mario vede una pratica ferma in OGNI stato del ciclo di vita ed Elena, essendone
// referente, può eseguire dal vivo ogni azione del referente. Le azioni dell'ufficio
// Overseas sono registrate dallo staff demo (Roberto Ferrari).
//
//   created                       -> lo studente costruisce la mappatura / carica il LA
//   waiting_for_la_approval       -> il referente approva/rifiuta il LA e gli esami
//   learning_agreement_approved   -> l'ufficio Overseas segna la pre-partenza completata
//   pre_departure_completed       -> lo studente inserisce le date di arrivo/partenza
//   mobility_in_progress          -> lo studente propone una modifica al LA / registra i voti
//   under_exam_recognition        -> il referente riconosce gli esami (con i voti)
//   exam_recognition_completed    -> l'ufficio Overseas chiude la pratica
//   closed / canceled             -> pratiche storiche, in sola lettura
//
// Copre anche i casi particolari: un LA rifiutato e ricaricato, una modifica del LA
// in attesa (da revisionare dal vivo), una modifica approvata tenuta nello storico,
// un riconoscimento esame rifiutato con motivazione e un annullamento sia da parte
// dello studente sia da parte dell'ufficio Overseas.
//
// In aggiunta vengono create alcune pratiche "di contorno" intestate ad altri studenti
// e con altri referenti: non servono alla demo dei tre account, ma rendono più completa
// e realistica la vista dell'ufficio Overseas (più studenti, più paesi e sedi nei
// riepiloghi della dashboard). Due di questi utenti (la studentessa Giulia Bianchi e il
// coordinatore Paolo Colombo) sono usati anche dalla suite di test e2e per verificare i
// controlli di accesso (uno studente non vede le pratiche altrui, un coordinatore non
// referente non può revisionare, ecc.).

// helper per i documenti di seed.
// Scrive davvero su disco un documento e restituisce il record DocumentVersion,
// usando la stessa convenzione delle rotte di upload, così i documenti seedati
// sono scaricabili da GET .../learning_agreement e .../transcript:
//   - Learning Agreement  -> ./uploads/learning_agreements/<appId>_<timestamp>.pdf
//   - Transcript          -> ./uploads/transcripts/<appId>_<timestamp>.pdf
// I byte del PDF vengono copiati dai template in ./seed_assets/.
const SEED_SOURCES = {
    learning_agreement:    { dir: 'uploads/learning_agreements', src: 'src/seed_assets/learning_agreement.pdf' },
    transcript_of_records: { dir: 'uploads/transcripts',         src: 'src/seed_assets/transcript_of_records.pdf' },
};

function saveSeedDocument(
    appId: mongoose.Types.ObjectId,
    documentType: 'learning_agreement' | 'transcript_of_records',
    versionNumber: number,
    uploadedBy: mongoose.Types.ObjectId,
    uploadedAt: Date,
) {
    const cfg = SEED_SOURCES[documentType];

    if (!fs.existsSync(cfg.src)) {
        throw new Error(
            `Seed asset not found: "${cfg.src}". ` +
            `Place the template PDFs in ./seed_assets/ (learning_agreement.pdf, transcript_of_records.pdf) ` +
            `before seeding, and run the server from the project root.`
        );
    }

    if (!fs.existsSync(cfg.dir)) fs.mkdirSync(cfg.dir, { recursive: true });

    // stesso nome usato a runtime "<appId>_<timestamp>.pdf"; un timestamp deterministico
    // ricavato da uploadedAt + versione rende il re-seed riproducibile e senza collisioni.
    const timestamp = uploadedAt.getTime() + versionNumber;
    const filePath  = `${cfg.dir}/${appId.toString()}_${timestamp}.pdf`;

    fs.copyFileSync(cfg.src, filePath);

    const label = documentType === 'learning_agreement' ? 'learning_agreement' : 'transcript_of_records';
    return {
        filePath,                                  // come req.file.path prodotto da multer
        fileName: `${label}_v${versionNumber}.pdf`, // come req.file.originalname (nome lato client)
        documentType,
        versionNumber,
        uploadedBy,
        uploadedAt,
    };
}

// helper per la mappatura esami.
// Costruisce una mappatura (corso estero -> corso Ca' Foscari). `extra` porta i campi
// opzionali di voto / riconoscimento, così ogni chiamata resta compatta.
function exam(
    foreingCourseCode: string, foreingCourseTitle: string, foreingCourseCredits: number,
    homeCourseCode: string, homeCourseTitle: string, homeCourseCredits: number,
    extra: any = {},
): any {
    return {
        foreingCourseCode, foreingCourseTitle, foreingCourseCredits,
        homeCourseCode, homeCourseTitle, homeCourseCredits,
        recognitionDecision: 'pending',
        ...extra,
    };
}

async function seedDb(): Promise<void> {
    console.log('Starting database seeding...');

    const printCredentials = () => {
        console.log('Account demo (stessi mostrati nella pagina di login, coprono tutto il flusso):');
        console.log('  [studente]  mario.rossi@stud.unive.it   -> student123');
        console.log('  [referente] elena.martinelli@unive.it   -> coord123');
        console.log('  [staff]     roberto.ferrari@unive.it     -> staff123');
        console.log('Altri utenti (pratiche di contorno per la vista dello staff; password come sopra):');
        console.log('  studenti: giulia.bianchi, luca.verdi, sara.neri, x.li, francesca.romano, davide.costa');
        console.log('  referenti: paolo.colombo, anna.greco');
    };

    const existingUsers = await userModel.getModel().countDocuments();
    if (existingUsers > 0) {
        console.log('Database already seeded, skipping.');
        printCredentials();
        return;
    }

    // sedi ospitanti (lista partner predefinita)
    const institutions = await hostInstitutionModel.getModel().insertMany([
        { name: "Xi'an Jiaotong-Liverpool University", country: 'China',       city: 'Suzhou',    website: 'https://www.xjtlu.edu.cn' },
        { name: 'Technical University of Munich',       country: 'Germany',     city: 'Munich',    website: 'https://www.tum.de' },
        { name: 'Uppsala University',                   country: 'Sweden',      city: 'Uppsala',   website: 'https://www.uu.se' },
        { name: 'KU Leuven',                            country: 'Belgium',     city: 'Leuven',    website: 'https://www.kuleuven.be' },
        { name: 'University of Lisbon',                 country: 'Portugal',    city: 'Lisbon',    website: 'https://www.ulisboa.pt' },
        { name: 'Sorbonne Université',                  country: 'France',      city: 'Paris',     website: 'https://www.sorbonne-universite.fr' },
        { name: 'Universitat de Barcelona',             country: 'Spain',       city: 'Barcelona', website: 'https://www.ub.edu' },
        { name: 'University of Amsterdam',              country: 'Netherlands', city: 'Amsterdam', website: 'https://www.uva.nl' },
        { name: 'Trinity College Dublin',              country: 'Ireland',     city: 'Dublin',    website: 'https://www.tcd.ie' },
    ]);

    if (institutions.length < 9) {
        throw new Error('Host institutions seeding failed');
    }

    const xjtluId     = institutions[0]!._id as mongoose.Types.ObjectId;
    const tumId       = institutions[1]!._id as mongoose.Types.ObjectId;
    const uppsalaId   = institutions[2]!._id as mongoose.Types.ObjectId;
    const leuvenId    = institutions[3]!._id as mongoose.Types.ObjectId;
    const lisbonId    = institutions[4]!._id as mongoose.Types.ObjectId;
    const sorbonneId  = institutions[5]!._id as mongoose.Types.ObjectId;
    const barcelonaId = institutions[6]!._id as mongoose.Types.ObjectId;
    const amsterdamId = institutions[7]!._id as mongoose.Types.ObjectId;
    const dublinId    = institutions[8]!._id as mongoose.Types.ObjectId;

    console.log(`Created ${institutions.length} host institutions`);

    // utenti
    // piccolo helper per evitare ripetizioni
    const makeUser = async (data: { name: string; surname: string; mail: string; role: string }, extra: Partial<any> = {}) => {
        const u = userModel.newUser(data);
        Object.assign(u, extra);
        u.setPassword(data.role === 'student' ? 'student123' : data.role === 'overseas_staff' ? 'staff123' : 'coord123');
        await u.save();
        return u._id as mongoose.Types.ObjectId;
    };

    // I tre account demo: tutte le pratiche "principali" (ogni stato) ruotano intorno a loro.
    const staffId    = await makeUser({ name: 'Roberto', surname: 'Ferrari',    mail: 'roberto.ferrari@unive.it',   role: 'overseas_staff' });
    const coord1Id   = await makeUser({ name: 'Elena',   surname: 'Martinelli', mail: 'elena.martinelli@unive.it',  role: 'academic_coordinator' }, { department: 'Computer Science' });
    const student1Id = await makeUser({ name: 'Mario',   surname: 'Rossi',      mail: 'mario.rossi@stud.unive.it',  role: 'student' }, { studentID: 'VR100001', degreeProgram: 'Computer Science' });

    // Altri referenti per le pratiche di contorno (Paolo è usato anche dai test e2e).
    const coord2Id = await makeUser({ name: 'Paolo', surname: 'Colombo', mail: 'paolo.colombo@unive.it', role: 'academic_coordinator' }, { department: 'Engineering' });
    const coord3Id = await makeUser({ name: 'Anna',  surname: 'Greco',   mail: 'anna.greco@unive.it',   role: 'academic_coordinator' }, { department: 'Economics' });

    // Altri studenti per le pratiche di contorno (Giulia è usata anche dai test e2e).
    const student2Id = await makeUser({ name: 'Giulia',    surname: 'Bianchi', mail: 'giulia.bianchi@stud.unive.it',   role: 'student' }, { studentID: 'VR100002', degreeProgram: 'Software Engineering' });
    const student3Id = await makeUser({ name: 'Luca',      surname: 'Verdi',   mail: 'luca.verdi@stud.unive.it',       role: 'student' }, { studentID: 'VR100003', degreeProgram: 'Computer Science' });
    const student4Id = await makeUser({ name: 'Sara',      surname: 'Neri',    mail: 'sara.neri@stud.unive.it',        role: 'student' }, { studentID: 'VR100004', degreeProgram: 'Data Science' });
    const student5Id = await makeUser({ name: 'Xiao',      surname: 'Li',      mail: 'x.li@stud.unive.it',             role: 'student' }, { studentID: 'VR100005', degreeProgram: 'Computer Science' });
    const student6Id = await makeUser({ name: 'Francesca', surname: 'Romano',  mail: 'francesca.romano@stud.unive.it', role: 'student' }, { studentID: 'VR100006', degreeProgram: 'Economics and Management' });
    const student7Id = await makeUser({ name: 'Davide',    surname: 'Costa',   mail: 'davide.costa@stud.unive.it',     role: 'student' }, { studentID: 'VR100007', degreeProgram: 'Computer Science' });

    console.log('Created users (3 account demo + 2 referenti e 6 studenti di contorno)');

    const App = mobilityApplicationModel.getModel();

    // tutte le pratiche sono dello studente demo (Mario Rossi), con referente la
    // coordinatrice demo (Elena Martinelli); le azioni dello staff sono di Roberto Ferrari.

    // approvazione di una mappatura in fase pre-partenza (senza voto); `by` è il referente
    const apprPre = (date: Date, by: mongoose.Types.ObjectId = coord1Id) =>
        ({ recognitionDecision: 'approved', recognitionNote: 'Mappatura approvata in fase pre-partenza.', recognitionDate: date, recognitionReviewedBy: by });
    // riconoscimento finale di un esame (con voto) dopo il rientro
    const apprFinal = (grade: string, date: Date, by: mongoose.Types.ObjectId = coord1Id) =>
        ({ gradeObtained: grade, examDate: date, recognitionDecision: 'approved', recognitionNote: 'Riconoscimento approvato.', recognitionDate: new Date('2024-09-01'), recognitionReviewedBy: by });

    // (1) CREATED - pratica vuota: Mario può costruire la mappatura e caricare il LA dal vivo.
    await App.create({
        student: student1Id, coordinator: coord1Id, hostInstitution: tumId,
        academicYear: '2025/2026', mobilityPeriod: 'second_semester',
        status: 'created',
        examMappings: [], documentVersions: [], laReviews: [], laModifications: [],
    });

    // (2) WAITING_FOR_LA_APPROVAL (nuova) - @ Uppsala.
    //     LA caricato, 3 esami in attesa: Elena può approvare il LA e ogni mappatura.
    const app2Id = new mongoose.Types.ObjectId();
    await App.create({
        _id: app2Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: uppsalaId,
        academicYear: '2025/2026', mobilityPeriod: 'first_semester',
        status: 'waiting_for_la_approval',
        examMappings: [
            exam('1DT060', 'Algorithms and Data Structures', 7.5, 'CT0204', 'Algoritmi e Strutture Dati', 6),
            exam('1DT072', 'Computer Networks',              5,   'CT0301', 'Reti di Calcolatori',         6),
            exam('1DL340', 'Distributed Systems',            7.5, 'CT0658', 'Sistemi Distribuiti',         6),
        ],
        documentVersions: [ saveSeedDocument(app2Id, 'learning_agreement', 1, student1Id, new Date('2025-10-05')) ],
        laReviews: [],
    });

    // (3) WAITING_FOR_LA_APPROVAL dopo un RIFIUTO - @ Sorbonne.
    //     Il LA v1 era stato rifiutato (con motivazione), il v2 è stato ricaricato e ora attende la revisione.
    const app3Id = new mongoose.Types.ObjectId();
    const app3LaV1 = new mongoose.Types.ObjectId();
    await App.create({
        _id: app3Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: sorbonneId,
        academicYear: '2025/2026', mobilityPeriod: 'second_semester',
        status: 'waiting_for_la_approval',
        examMappings: [
            exam('LU3IN001', 'Cryptography',          6, 'CT0539', 'Crittografia',          6),
            exam('LU3IN025', 'Operating Systems',     6, 'CT0361', 'Sistemi Operativi',     6),
        ],
        documentVersions: [
            { _id: app3LaV1, ...saveSeedDocument(app3Id, 'learning_agreement', 1, student1Id, new Date('2025-10-12')) },
            saveSeedDocument(app3Id, 'learning_agreement', 2, student1Id, new Date('2025-10-20')),
        ],
        laReviews: [
            { documentVersionId: app3LaV1, reviewedBy: coord1Id, decision: 'rejected',
              motivation: 'Il corso "Cryptography" non copre i contenuti minimi richiesti: si richiede una mappatura alternativa o un programma aggiornato.',
              reviewedAt: new Date('2025-10-15') },
        ],
    });

    // (4) LEARNING_AGREEMENT_APPROVED - @ KU Leuven.
    //     LA approvato e tutti gli esami approvati: l'ufficio Overseas può segnare la pre-partenza completata.
    const app4Id = new mongoose.Types.ObjectId();
    const app4La = new mongoose.Types.ObjectId();
    await App.create({
        _id: app4Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: leuvenId,
        academicYear: '2025/2026', mobilityPeriod: 'full_year',
        status: 'learning_agreement_approved',
        examMappings: [
            exam('H02A4A', 'Advanced Databases',     6, 'CT0371', 'Basi di Dati',                6, apprPre(new Date('2025-09-28'))),
            exam('H05N0A', 'Machine Learning',        6, 'CT0602', 'Apprendimento Automatico',    6, apprPre(new Date('2025-09-28'))),
            exam('H09B1A', 'Statistics for Data Science', 6, 'CT0613', 'Statistica',              6, apprPre(new Date('2025-09-28'))),
        ],
        documentVersions: [ { _id: app4La, ...saveSeedDocument(app4Id, 'learning_agreement', 1, student1Id, new Date('2025-09-20')) } ],
        laReviews: [ { documentVersionId: app4La, reviewedBy: coord1Id, decision: 'approved', reviewedAt: new Date('2025-09-28') } ],
    });

    // (5) PRE_DEPARTURE_COMPLETED - @ Lisbona.
    //     Lo studente ora può inserire le date effettive di arrivo/partenza.
    const app5Id = new mongoose.Types.ObjectId();
    const app5La = new mongoose.Types.ObjectId();
    await App.create({
        _id: app5Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: lisbonId,
        academicYear: '2025/2026', mobilityPeriod: 'second_semester',
        status: 'pre_departure_completed',
        examMappings: [
            exam('CC2006', 'Database Systems',       6, 'CT0371', 'Basi di Dati',          6, apprPre(new Date('2025-11-10'))),
            exam('CC3001', 'Web Technologies',       6, 'CT0440', 'Tecnologie Web',        6, apprPre(new Date('2025-11-10'))),
        ],
        documentVersions: [ { _id: app5La, ...saveSeedDocument(app5Id, 'learning_agreement', 1, student1Id, new Date('2025-10-01')) } ],
        laReviews: [ { documentVersionId: app5La, reviewedBy: coord1Id, decision: 'approved', reviewedAt: new Date('2025-10-10') } ],
        preDepartureCompletedAt: new Date('2025-11-15'), preDepartureCompletedBy: staffId,
    });

    // (6) MOBILITY_IN_PROGRESS (nessuna modifica in attesa) - @ TUM.
    //     Studente all'estero: può proporre una modifica al LA o (dopo il ToR) registrare i voti.
    const app6Id = new mongoose.Types.ObjectId();
    const app6La = new mongoose.Types.ObjectId();
    await App.create({
        _id: app6Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: tumId,
        academicYear: '2024/2025', mobilityPeriod: 'second_semester',
        status: 'mobility_in_progress',
        examMappings: [
            exam('IN2003', 'Software Engineering',   6, 'CT0442', 'Ingegneria del Software', 6, apprPre(new Date('2025-01-18'))),
            exam('IN2107', 'Cloud Computing',        5, 'CT0372', 'Cloud Computing',         6, apprPre(new Date('2025-01-18'))),
        ],
        documentVersions: [ { _id: app6La, ...saveSeedDocument(app6Id, 'learning_agreement', 1, student1Id, new Date('2025-01-10')) } ],
        laReviews: [ { documentVersionId: app6La, reviewedBy: coord1Id, decision: 'approved', reviewedAt: new Date('2025-01-18') } ],
        preDepartureCompletedAt: new Date('2025-02-01'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2025-02-10'),
    });

    // (7) MOBILITY_IN_PROGRESS con una modifica al LA IN ATTESA - @ TUM.
    //     Mostra il flusso "durante la mobilità -> modifica il LA": entrando come Elena
    //     compare una modifica da approvare/rifiutare (se rifiutata si ripristina la mappatura precedente).
    const app7Id   = new mongoose.Types.ObjectId();
    const app7LaV1 = new mongoose.Types.ObjectId();
    const app7LaV2 = new mongoose.Types.ObjectId();
    const app7Previous = [
        exam('IN2222', 'Computer Graphics', 6, 'CT0463', 'Computer Grafica', 6,
             { _id: new mongoose.Types.ObjectId(), ...apprPre(new Date('2025-01-20')) }),
    ];
    await App.create({
        _id: app7Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: tumId,
        academicYear: '2024/2025', mobilityPeriod: 'second_semester',
        status: 'mobility_in_progress',
        // mappatura attualmente applicata (proposta), riconoscimento riportato a pending finché la proposta è aperta
        examMappings: [
            exam('IN2375', 'Advanced Computer Graphics', 8, 'CT0463', 'Computer Grafica', 6),
            exam('IN2381', 'Virtual & Augmented Reality', 6, 'CT0464', 'Realtà Virtuale',  6),
        ],
        documentVersions: [
            { _id: app7LaV1, ...saveSeedDocument(app7Id, 'learning_agreement', 1, student1Id, new Date('2025-01-08')) },
            { _id: app7LaV2, ...saveSeedDocument(app7Id, 'learning_agreement', 2, student1Id, new Date('2025-03-15')) },
        ],
        laReviews: [ { documentVersionId: app7LaV1, reviewedBy: coord1Id, decision: 'approved', reviewedAt: new Date('2025-01-15') } ],
        laModifications: [
            { description: 'Sostituzione di "Computer Graphics" con "Advanced Computer Graphics" e aggiunta di "Virtual & Augmented Reality", come da nuovo Learning Agreement allegato.',
              status: 'pending', newDocumentVersionId: app7LaV2, previousExamMappings: app7Previous,
              proposedBy: student1Id, proposedAt: new Date('2025-03-15') },
        ],
        preDepartureCompletedAt: new Date('2025-02-01'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2025-02-12'),
    });

    // (8) UNDER_EXAM_RECOGNITION - @ KU Leuven.
    //     ToR caricato, voti inseriti. Un esame già approvato, uno RIFIUTATO (con
    //     motivazione), uno ancora IN ATTESA: Elena può riconoscere quello pending dal vivo.
    const app8Id  = new mongoose.Types.ObjectId();
    const app8La  = new mongoose.Types.ObjectId();
    const app8Tor = new mongoose.Types.ObjectId();
    await App.create({
        _id: app8Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: leuvenId,
        academicYear: '2023/2024', mobilityPeriod: 'first_semester',
        status: 'under_exam_recognition',
        examMappings: [
            exam('H02C5A', 'Artificial Intelligence', 6, 'CT0601', 'Intelligenza Artificiale', 6,
                 { gradeObtained: '17/20', examDate: new Date('2024-01-15'),
                   recognitionDecision: 'approved', recognitionNote: 'Riconoscimento approvato.', recognitionDate: new Date('2024-02-10'), recognitionReviewedBy: coord1Id }),
            exam('H07Z9A', 'Natural Language Processing', 4, 'CT0605', 'Elaborazione del Linguaggio Naturale', 6,
                 { gradeObtained: '11/20', examDate: new Date('2024-01-20'),
                   recognitionDecision: 'rejected', recognitionNote: 'I crediti (4 ECTS) non sono sufficienti a coprire i 6 CFU del corso di Ca\' Foscari: riconoscimento respinto.', recognitionDate: new Date('2024-02-10'), recognitionReviewedBy: coord1Id }),
            exam('H05K1A', 'Computer Vision', 6, 'CT0603', 'Visione Artificiale', 6,
                 { gradeObtained: '18/20', examDate: new Date('2024-01-26') }), // voto registrato, riconoscimento ancora in attesa
        ],
        documentVersions: [
            { _id: app8La,  ...saveSeedDocument(app8Id, 'learning_agreement',    1, student1Id, new Date('2023-09-05')) },
            { _id: app8Tor, ...saveSeedDocument(app8Id, 'transcript_of_records', 1, student1Id, new Date('2024-02-01')) },
        ],
        laReviews: [ { documentVersionId: app8La, reviewedBy: coord1Id, decision: 'approved', reviewedAt: new Date('2023-09-12') } ],
        preDepartureCompletedAt: new Date('2023-09-20'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2023-09-28'), actualDepartureDate: new Date('2024-01-30'),
    });

    // (9) EXAM_RECOGNITION_COMPLETED - @ Lisbona.
    //     Tutti gli esami con voto e riconosciuti: l'ufficio Overseas può chiudere la pratica.
    const app9Id  = new mongoose.Types.ObjectId();
    const app9La  = new mongoose.Types.ObjectId();
    const app9Tor = new mongoose.Types.ObjectId();
    await App.create({
        _id: app9Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: lisbonId,
        academicYear: '2023/2024', mobilityPeriod: 'full_year',
        status: 'exam_recognition_completed',
        examMappings: [
            exam('CC4001', 'Web Technologies', 6, 'CT0440', 'Tecnologie Web',  6, apprFinal('18/20', new Date('2024-05-10'))),
            exam('CC4010', 'Cloud Computing',  6, 'CT0372', 'Cloud Computing', 6, apprFinal('19/20', new Date('2024-06-02'))),
        ],
        documentVersions: [
            { _id: app9La,  ...saveSeedDocument(app9Id, 'learning_agreement',    1, student1Id, new Date('2023-09-01')) },
            { _id: app9Tor, ...saveSeedDocument(app9Id, 'transcript_of_records', 1, student1Id, new Date('2024-07-01')) },
        ],
        laReviews: [ { documentVersionId: app9La, reviewedBy: coord1Id, decision: 'approved', reviewedAt: new Date('2023-09-08') } ],
        preDepartureCompletedAt: new Date('2023-09-15'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2023-09-20'), actualDepartureDate: new Date('2024-06-30'),
    });

    // (10) CLOSED con una modifica APPROVATA nello storico - @ XJTLU.
    //      Ciclo completo con una modifica al LA approvata (la nuova mappatura è stata mantenuta).
    const app10Id   = new mongoose.Types.ObjectId();
    const app10LaV1 = new mongoose.Types.ObjectId();
    const app10LaV2 = new mongoose.Types.ObjectId();
    const app10Tor  = new mongoose.Types.ObjectId();
    const app10Previous = [
        exam('CSE301', 'Introduction to Artificial Intelligence', 5, 'CT0601', 'Intelligenza Artificiale', 6,
             { _id: new mongoose.Types.ObjectId(), ...apprPre(new Date('2023-08-28')) }),
    ];
    await App.create({
        _id: app10Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: xjtluId,
        academicYear: '2023/2024', mobilityPeriod: 'full_year',
        status: 'closed',
        // mappatura finale (dopo la modifica), con voti e riconosciuta
        examMappings: [
            exam('CSE305', 'Deep Learning', 5, 'CT0601', 'Intelligenza Artificiale', 6,
                 { gradeObtained: 'A',  examDate: new Date('2024-05-20'),
                   recognitionDecision: 'approved', recognitionNote: 'Eccellente risultato - riconoscimento completo approvato.', recognitionDate: new Date('2024-09-10'), recognitionReviewedBy: coord1Id }),
            exam('CSE410', 'Big Data Analytics', 5, 'CT0658', 'Sistemi Distribuiti', 6,
                 { gradeObtained: 'A-', examDate: new Date('2024-05-28'),
                   recognitionDecision: 'approved', recognitionNote: 'Riconoscimento approvato.', recognitionDate: new Date('2024-09-10'), recognitionReviewedBy: coord1Id }),
        ],
        documentVersions: [
            { _id: app10LaV1, ...saveSeedDocument(app10Id, 'learning_agreement',    1, student1Id, new Date('2023-08-20')) },
            { _id: app10LaV2, ...saveSeedDocument(app10Id, 'learning_agreement',    2, student1Id, new Date('2023-11-02')) },
            { _id: app10Tor,  ...saveSeedDocument(app10Id, 'transcript_of_records', 1, student1Id, new Date('2024-07-05')) },
        ],
        laReviews: [ { documentVersionId: app10LaV1, reviewedBy: coord1Id, decision: 'approved', reviewedAt: new Date('2023-08-28') } ],
        laModifications: [
            { description: 'Sostituzione di "Introduction to Artificial Intelligence" con "Deep Learning" e aggiunta di "Big Data Analytics".',
              status: 'approved', newDocumentVersionId: app10LaV2, previousExamMappings: app10Previous,
              proposedBy: student1Id, proposedAt: new Date('2023-11-02'), reviewedBy: coord1Id, reviewedAt: new Date('2023-11-08') },
        ],
        preDepartureCompletedAt: new Date('2023-08-30'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2023-09-01'), actualDepartureDate: new Date('2024-06-30'),
        closedAt: new Date('2024-09-15'), closedBy: staffId,
    });

    // (11) CLOSED (semplice) - @ Barcellona. Un'altra pratica completata.
    const app11Id  = new mongoose.Types.ObjectId();
    const app11La  = new mongoose.Types.ObjectId();
    const app11Tor = new mongoose.Types.ObjectId();
    await App.create({
        _id: app11Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: barcelonaId,
        academicYear: '2022/2023', mobilityPeriod: 'second_semester',
        status: 'closed',
        examMappings: [
            exam('362442', 'International Economics', 6, 'ET2002', 'Economia Internazionale', 6,
                 { gradeObtained: '8/10', examDate: new Date('2023-06-12'),
                   recognitionDecision: 'approved', recognitionNote: 'Riconoscimento approvato.', recognitionDate: new Date('2023-09-20'), recognitionReviewedBy: coord1Id }),
            exam('362451', 'Financial Markets', 6, 'ET2010', 'Mercati Finanziari', 6,
                 { gradeObtained: '9/10', examDate: new Date('2023-06-20'),
                   recognitionDecision: 'approved', recognitionNote: 'Riconoscimento approvato.', recognitionDate: new Date('2023-09-20'), recognitionReviewedBy: coord1Id }),
        ],
        documentVersions: [
            { _id: app11La,  ...saveSeedDocument(app11Id, 'learning_agreement',    1, student1Id, new Date('2023-01-20')) },
            { _id: app11Tor, ...saveSeedDocument(app11Id, 'transcript_of_records', 1, student1Id, new Date('2023-07-10')) },
        ],
        laReviews: [ { documentVersionId: app11La, reviewedBy: coord1Id, decision: 'approved', reviewedAt: new Date('2023-01-27') } ],
        preDepartureCompletedAt: new Date('2023-01-30'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2023-02-08'), actualDepartureDate: new Date('2023-06-30'),
        closedAt: new Date('2023-09-25'), closedBy: staffId,
    });

    // (12) CANCELED dallo studente (prima della partenza) - @ Uppsala.
    const app12Id = new mongoose.Types.ObjectId();
    const app12La = new mongoose.Types.ObjectId();
    await App.create({
        _id: app12Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: uppsalaId,
        academicYear: '2025/2026', mobilityPeriod: 'first_semester',
        status: 'canceled',
        examMappings: [ exam('1DT096', 'Operating Systems', 5, 'CT0361', 'Sistemi Operativi', 6) ],
        documentVersions: [ { _id: app12La, ...saveSeedDocument(app12Id, 'learning_agreement', 1, student1Id, new Date('2025-09-15')) } ],
        laReviews: [],
        canceledAt: new Date('2025-09-25'), canceledBy: student1Id,
        cancelReason: 'Rinuncia per motivi personali prima della partenza.',
    });

    // (13) CANCELED dall'ufficio Overseas - @ Amsterdam.
    const app13Id = new mongoose.Types.ObjectId();
    const app13La = new mongoose.Types.ObjectId();
    await App.create({
        _id: app13Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: amsterdamId,
        academicYear: '2025/2026', mobilityPeriod: 'first_semester',
        status: 'canceled',
        examMappings: [
            exam('5062ALG6Y', 'Algorithms',         6, 'CT0204', 'Algoritmi e Strutture Dati', 6),
            exam('5072DASP6Y', 'Data Structures',   6, 'CT0658', 'Sistemi Distribuiti',        6),
        ],
        documentVersions: [ { _id: app13La, ...saveSeedDocument(app13Id, 'learning_agreement', 1, student1Id, new Date('2025-09-10')) } ],
        laReviews: [],
        canceledAt: new Date('2025-09-22'), canceledBy: staffId,
        cancelReason: 'Pratica annullata dall\'ufficio Overseas: documentazione incompleta entro i termini previsti.',
    });

    // (14) WAITING_FOR_LA_APPROVAL - @ Trinity College Dublin.
    //      Un altro LA da revisionare dal vivo, con esami di area economica.
    const app14Id = new mongoose.Types.ObjectId();
    await App.create({
        _id: app14Id,
        student: student1Id, coordinator: coord1Id, hostInstitution: dublinId,
        academicYear: '2025/2026', mobilityPeriod: 'full_year',
        status: 'waiting_for_la_approval',
        examMappings: [
            exam('ECU33011', 'Econometrics',          5, 'ET2030', 'Econometria',            6),
            exam('BUU33580', 'Corporate Finance',     5, 'ET2015', 'Finanza Aziendale',      6),
        ],
        documentVersions: [ saveSeedDocument(app14Id, 'learning_agreement', 1, student1Id, new Date('2025-10-18')) ],
        laReviews: [],
    });

    // -------------------------------------------------------------------------
    // Pratiche di contorno: intestate ad altri studenti e con altri referenti
    // (Paolo, Anna). Non servono alla demo dei tre account, ma rendono più ricca
    // e realistica la vista dell'ufficio Overseas (più studenti, paesi e sedi).
    // -------------------------------------------------------------------------

    // Giulia @ Uppsala, ref. Paolo - in attesa di approvazione del LA.
    const b1Id = new mongoose.Types.ObjectId();
    await App.create({
        _id: b1Id,
        student: student2Id, coordinator: coord2Id, hostInstitution: uppsalaId,
        academicYear: '2025/2026', mobilityPeriod: 'first_semester',
        status: 'waiting_for_la_approval',
        examMappings: [
            exam('1DT065', 'Functional Programming', 5, 'CT0331', 'Programmazione Funzionale', 6),
            exam('1DL301', 'Database Design',         5, 'CT0371', 'Basi di Dati',              6),
        ],
        documentVersions: [ saveSeedDocument(b1Id, 'learning_agreement', 1, student2Id, new Date('2025-10-08')) ],
        laReviews: [],
    });

    // Luca @ Sorbonne, ref. Paolo - LA approvato (pronta per la pre-partenza).
    const b2Id = new mongoose.Types.ObjectId();
    const b2La = new mongoose.Types.ObjectId();
    await App.create({
        _id: b2Id,
        student: student3Id, coordinator: coord2Id, hostInstitution: sorbonneId,
        academicYear: '2025/2026', mobilityPeriod: 'second_semester',
        status: 'learning_agreement_approved',
        examMappings: [
            exam('LU3IN040', 'Machine Learning', 6, 'CT0602', 'Apprendimento Automatico', 6, apprPre(new Date('2025-09-30'), coord2Id)),
            exam('LU3IN033', 'Computer Vision',  6, 'CT0603', 'Visione Artificiale',      6, apprPre(new Date('2025-09-30'), coord2Id)),
        ],
        documentVersions: [ { _id: b2La, ...saveSeedDocument(b2Id, 'learning_agreement', 1, student3Id, new Date('2025-09-22')) } ],
        laReviews: [ { documentVersionId: b2La, reviewedBy: coord2Id, decision: 'approved', reviewedAt: new Date('2025-09-30') } ],
    });

    // Sara @ KU Leuven, ref. Anna - pre-partenza completata.
    const b3Id = new mongoose.Types.ObjectId();
    const b3La = new mongoose.Types.ObjectId();
    await App.create({
        _id: b3Id,
        student: student4Id, coordinator: coord3Id, hostInstitution: leuvenId,
        academicYear: '2025/2026', mobilityPeriod: 'full_year',
        status: 'pre_departure_completed',
        examMappings: [
            exam('H09C1A', 'Econometrics',        6, 'ET2030', 'Econometria',       6, apprPre(new Date('2025-10-05'), coord3Id)),
            exam('H0B11A', 'Financial Economics', 6, 'ET2015', 'Finanza Aziendale', 6, apprPre(new Date('2025-10-05'), coord3Id)),
        ],
        documentVersions: [ { _id: b3La, ...saveSeedDocument(b3Id, 'learning_agreement', 1, student4Id, new Date('2025-09-25')) } ],
        laReviews: [ { documentVersionId: b3La, reviewedBy: coord3Id, decision: 'approved', reviewedAt: new Date('2025-10-05') } ],
        preDepartureCompletedAt: new Date('2025-10-12'), preDepartureCompletedBy: staffId,
    });

    // Xiao @ TUM, ref. Paolo - mobilità in corso.
    const b4Id = new mongoose.Types.ObjectId();
    const b4La = new mongoose.Types.ObjectId();
    await App.create({
        _id: b4Id,
        student: student5Id, coordinator: coord2Id, hostInstitution: tumId,
        academicYear: '2024/2025', mobilityPeriod: 'second_semester',
        status: 'mobility_in_progress',
        examMappings: [
            exam('IN2064', 'Machine Learning', 6, 'CT0602', 'Apprendimento Automatico', 6, apprPre(new Date('2025-01-20'), coord2Id)),
            exam('IN2346', 'Deep Learning',    6, 'CT0601', 'Intelligenza Artificiale', 6, apprPre(new Date('2025-01-20'), coord2Id)),
        ],
        documentVersions: [ { _id: b4La, ...saveSeedDocument(b4Id, 'learning_agreement', 1, student5Id, new Date('2025-01-12')) } ],
        laReviews: [ { documentVersionId: b4La, reviewedBy: coord2Id, decision: 'approved', reviewedAt: new Date('2025-01-20') } ],
        preDepartureCompletedAt: new Date('2025-02-01'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2025-02-09'),
    });

    // Francesca @ Barcellona, ref. Anna - esami in riconoscimento.
    const b5Id  = new mongoose.Types.ObjectId();
    const b5La  = new mongoose.Types.ObjectId();
    const b5Tor = new mongoose.Types.ObjectId();
    await App.create({
        _id: b5Id,
        student: student6Id, coordinator: coord3Id, hostInstitution: barcelonaId,
        academicYear: '2023/2024', mobilityPeriod: 'first_semester',
        status: 'under_exam_recognition',
        examMappings: [
            exam('364321', 'Marketing Management', 6, 'ET2050', 'Marketing', 6, apprFinal('7/10', new Date('2024-01-18'), coord3Id)),
            exam('364330', 'Business Analytics',   6, 'ET2060', 'Analisi dei Dati Aziendali', 6,
                 { gradeObtained: '8/10', examDate: new Date('2024-01-24') }), // voto inserito, riconoscimento ancora in attesa
        ],
        documentVersions: [
            { _id: b5La,  ...saveSeedDocument(b5Id, 'learning_agreement',    1, student6Id, new Date('2023-09-04')) },
            { _id: b5Tor, ...saveSeedDocument(b5Id, 'transcript_of_records', 1, student6Id, new Date('2024-02-02')) },
        ],
        laReviews: [ { documentVersionId: b5La, reviewedBy: coord3Id, decision: 'approved', reviewedAt: new Date('2023-09-11') } ],
        preDepartureCompletedAt: new Date('2023-09-18'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2023-09-25'), actualDepartureDate: new Date('2024-01-29'),
    });

    // Davide @ Amsterdam, ref. Anna - chiusa.
    const b6Id  = new mongoose.Types.ObjectId();
    const b6La  = new mongoose.Types.ObjectId();
    const b6Tor = new mongoose.Types.ObjectId();
    await App.create({
        _id: b6Id,
        student: student7Id, coordinator: coord3Id, hostInstitution: amsterdamId,
        academicYear: '2022/2023', mobilityPeriod: 'full_year',
        status: 'closed',
        examMappings: [
            exam('5062DASP', 'Data Structures',  6, 'CT0204', 'Algoritmi e Strutture Dati', 6, apprFinal('8/10', new Date('2023-05-15'), coord3Id)),
            exam('5072NETW', 'Computer Networks', 6, 'CT0301', 'Reti di Calcolatori',        6, apprFinal('9/10', new Date('2023-05-22'), coord3Id)),
        ],
        documentVersions: [
            { _id: b6La,  ...saveSeedDocument(b6Id, 'learning_agreement',    1, student7Id, new Date('2022-08-25')) },
            { _id: b6Tor, ...saveSeedDocument(b6Id, 'transcript_of_records', 1, student7Id, new Date('2023-06-10')) },
        ],
        laReviews: [ { documentVersionId: b6La, reviewedBy: coord3Id, decision: 'approved', reviewedAt: new Date('2022-09-01') } ],
        preDepartureCompletedAt: new Date('2022-09-05'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2022-09-10'), actualDepartureDate: new Date('2023-06-30'),
        closedAt: new Date('2023-09-10'), closedBy: staffId,
    });

    // Luca @ Lisbona, ref. Paolo - riconoscimento completato (pronta per la chiusura).
    const b7Id  = new mongoose.Types.ObjectId();
    const b7La  = new mongoose.Types.ObjectId();
    const b7Tor = new mongoose.Types.ObjectId();
    await App.create({
        _id: b7Id,
        student: student3Id, coordinator: coord2Id, hostInstitution: lisbonId,
        academicYear: '2023/2024', mobilityPeriod: 'second_semester',
        status: 'exam_recognition_completed',
        examMappings: [
            exam('CC2010', 'Operating Systems', 6, 'CT0361', 'Sistemi Operativi', 6, apprFinal('17/20', new Date('2024-05-12'), coord2Id)),
            exam('CC2015', 'Compilers',         6, 'CT0454', 'Compilatori',       6, apprFinal('18/20', new Date('2024-06-01'), coord2Id)),
        ],
        documentVersions: [
            { _id: b7La,  ...saveSeedDocument(b7Id, 'learning_agreement',    1, student3Id, new Date('2023-09-02')) },
            { _id: b7Tor, ...saveSeedDocument(b7Id, 'transcript_of_records', 1, student3Id, new Date('2024-07-02')) },
        ],
        laReviews: [ { documentVersionId: b7La, reviewedBy: coord2Id, decision: 'approved', reviewedAt: new Date('2023-09-09') } ],
        preDepartureCompletedAt: new Date('2023-09-16'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2023-09-21'), actualDepartureDate: new Date('2024-06-28'),
    });

    // Sara @ Dublino, ref. Anna - annullata dalla studentessa.
    const b8Id = new mongoose.Types.ObjectId();
    await App.create({
        _id: b8Id,
        student: student4Id, coordinator: coord3Id, hostInstitution: dublinId,
        academicYear: '2025/2026', mobilityPeriod: 'first_semester',
        status: 'canceled',
        examMappings: [ exam('ECU33021', 'Macroeconomics', 5, 'ET2005', 'Macroeconomia', 6) ],
        documentVersions: [],
        laReviews: [],
        canceledAt: new Date('2025-09-12'), canceledBy: student4Id,
        cancelReason: 'Rinuncia per sovrapposizione con un tirocinio.',
    });

    // Xiao @ XJTLU, ref. Paolo - chiusa.
    const b9Id  = new mongoose.Types.ObjectId();
    const b9La  = new mongoose.Types.ObjectId();
    const b9Tor = new mongoose.Types.ObjectId();
    await App.create({
        _id: b9Id,
        student: student5Id, coordinator: coord2Id, hostInstitution: xjtluId,
        academicYear: '2022/2023', mobilityPeriod: 'full_year',
        status: 'closed',
        examMappings: [
            exam('CSE201', 'Software Engineering', 5, 'CT0442', 'Ingegneria del Software', 6, apprFinal('A',  new Date('2023-05-18'), coord2Id)),
            exam('CSE210', 'Distributed Systems',  5, 'CT0658', 'Sistemi Distribuiti',     6, apprFinal('B+', new Date('2023-05-26'), coord2Id)),
        ],
        documentVersions: [
            { _id: b9La,  ...saveSeedDocument(b9Id, 'learning_agreement',    1, student5Id, new Date('2022-08-22')) },
            { _id: b9Tor, ...saveSeedDocument(b9Id, 'transcript_of_records', 1, student5Id, new Date('2023-07-04')) },
        ],
        laReviews: [ { documentVersionId: b9La, reviewedBy: coord2Id, decision: 'approved', reviewedAt: new Date('2022-08-29') } ],
        preDepartureCompletedAt: new Date('2022-08-31'), preDepartureCompletedBy: staffId,
        actualArrivalDate: new Date('2022-09-02'), actualDepartureDate: new Date('2023-06-29'),
        closedAt: new Date('2023-09-12'), closedBy: staffId,
    });

    console.log('Created 23 mobility applications (14 dello studente demo in ogni stato + 9 di contorno)');
    printCredentials();
}

export default seedDb;
export const seedDatabase = seedDb;

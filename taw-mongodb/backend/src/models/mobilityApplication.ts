import mongoose = require('mongoose');

/*
    Modello Mongoose per le pratiche di mobilità (MobilityApplication).
    E' il cuore dell'applicazione: un documento rappresenta la pratica di uno
    studente con tutti i dati collegati (mappatura esami, versioni dei documenti,
    revisioni, modifiche) dentro un unico documento.

    Campi principali:
    - student: ObjectId (riferimento allo User studente)
    - coordinator: ObjectId (riferimento allo User docente referente)
    - hostInstitution: ObjectId (riferimento alla sede ospitante)

    - academicYear: string (es. "2023/2024")
    - mobilityPeriod: "first_semester" | "second_semester" | "full_year"
    - status: string (vedi il tipo ApplicationStatus sotto)

    - examMappings: array di sotto-documenti ExamMapping
    - documentVersions: array di sotto-documenti DocumentVersion (storico LA + ToR)
    - laReviews: array di sotto-documenti LAReview (revisioni del LA)
    - laModifications: array di sotto-documenti LAModification (modifiche durante la mobilità)

    - preDepartureCompletedAt / preDepartureCompletedBy: completamento pre-partenza
    - actualArrivalDate / actualDepartureDate: date effettive di arrivo e partenza
    - closedAt / closedBy: chiusura della pratica
    - canceledAt / canceledBy / cancelReason: annullamento della pratica

    Sotto-documenti:
    - ExamMapping: corrispondenza tra un esame della sede ospitante e uno del piano
      di Ca' Foscari, più la decisione di riconoscimento del referente dopo la mobilità.
    - DocumentVersion: una versione di un documento caricato (LA o ToR). Il file vero
      sta nel filesystem, qui salviamo i metadati.
    - LAReview: revisione di una versione del LA da parte del referente.
    - LAModification: modifica proposta dallo studente durante la mobilità; tiene
      anche lo snapshot della mappatura precedente per ripristinarla in caso di rifiuto.
*/



// tipi enumerati

// periodo di mobilità
export type MobilityPeriod   = "first_semester" | "second_semester" | "full_year";

// stato della pratica
export type ApplicationStatus =
    | "created"
    | "waiting_for_la_approval"
    | "learning_agreement_approved"
    | "pre_departure_completed"
    | "mobility_in_progress"
    | "under_exam_recognition"
    | "exam_recognition_completed"
    | "closed"
    | "canceled";

// decisione di una revisione
export type ReviewDecision   = "pending" | "approved" | "rejected";

// tipo di documento
export type DocumentType     = "learning_agreement" | "transcript_of_records";


// sotto-documento per la mappatura di un esame
export interface ExamMapping extends mongoose.Document {
    foreingCourseCode: string,
    foreingCourseTitle: string,
    foreingCourseCredits: number,
    homeCourseCode: string,
    homeCourseTitle: string,
    homeCourseCredits: number,
    // compilati dallo studente dopo il rientro
    gradeObtained?:         string,
    examDate?:              Date,
    // compilati dal referente durante il riconoscimento dopo la mobilità
    recognitionDecision?:  ReviewDecision,
    recognitionNote?:       string,
    recognitionDate?:       Date,
    recognitionReviewedBy?: mongoose.Types.ObjectId,
}

// sotto-documento con i metadati di un documento caricato (il file sta su disco)
export interface DocumentVersion extends mongoose.Document {
    filePath:    string,
    fileName:    string,
    documentType: DocumentType,
    versionNumber: number,
    uploadedBy:  mongoose.Types.ObjectId,
    uploadedAt:  Date,
}


// sotto-documento per la revisione del LA da parte del referente
export interface LAReview extends mongoose.Document {
    documentVersionId: mongoose.Types.ObjectId,
    decision:          ReviewDecision,
    motivation?:       string,
    reviewedBy?:       mongoose.Types.ObjectId,
    reviewedAt?:       Date,
}

// sotto-documento per la modifica del LA proposta dallo studente durante la mobilità
export interface LAModification extends mongoose.Document {
    description:          string,
    status:               ReviewDecision,
    newDocumentVersionId: mongoose.Types.ObjectId,
    previousExamMappings: any[],
    proposedBy:           mongoose.Types.ObjectId,
    proposedAt:           Date,
    // compilati dal referente in fase di revisione
    reviewedBy?:          mongoose.Types.ObjectId,
    reviewedAt?:          Date,
    motivation?:          string,                 // obbligatoria quando status = "rejected"
}

// interfaccia principale della pratica di mobilità
export interface MobilityApplication extends mongoose.Document {
    student:         mongoose.Types.ObjectId,
    coordinator:     mongoose.Types.ObjectId,
    hostInstitution: mongoose.Types.ObjectId,

    academicYear:    string,
    mobilityPeriod:  MobilityPeriod,
    status:          ApplicationStatus,

    examMappings:    mongoose.Types.DocumentArray<ExamMapping>,

    // storico documenti (LA + ToR insieme, filtrati per documentType)
    documentVersions: mongoose.Types.DocumentArray<DocumentVersion>,
    laReviews:        mongoose.Types.DocumentArray<LAReview>,

    // modifiche alla mappatura / al LA proposte durante la mobilità (Step 2)
    laModifications:  mongoose.Types.DocumentArray<LAModification>,

    // dati pre-partenza
    preDepartureCompletedAt?: Date,
    preDepartureCompletedBy?: mongoose.Types.ObjectId,

    // dati mobilità
    actualArrivalDate?:   Date,
    actualDepartureDate?: Date,

    // dati chiusura
    closedAt?: Date,
    closedBy?: mongoose.Types.ObjectId,

    // dati annullamento
    canceledAt?:    Date,
    canceledBy?:    mongoose.Types.ObjectId,
    cancelReason?:  string,
}

// schemi Mongoose

const examMappingSchema = new mongoose.Schema<ExamMapping>({
    foreingCourseCode:    { type: mongoose.SchemaTypes.String, required: true },
    foreingCourseTitle:   { type: mongoose.SchemaTypes.String, required: true },
    foreingCourseCredits: { type: mongoose.SchemaTypes.Number, required: true },

    homeCourseCode:    { type: mongoose.SchemaTypes.String, required: true },
    homeCourseTitle:   { type: mongoose.SchemaTypes.String, required: true },
    homeCourseCredits: { type: mongoose.SchemaTypes.Number, required: true },

    gradeObtained: { type: mongoose.SchemaTypes.String,  required: false, default: null },
    examDate:      { type: mongoose.SchemaTypes.Date,    required: false, default: null },

    recognitionDecision:    { type: mongoose.SchemaTypes.String, enum: ["pending","approved","rejected"], default: "pending" , required: false },
    recognitionNote:        { type: mongoose.SchemaTypes.String, required: false, default: null },
    recognitionDate:        { type: mongoose.SchemaTypes.Date,   required: false, default: null },
    recognitionReviewedBy:  { type: mongoose.SchemaTypes.ObjectId, ref: "User", required: false },
});

const documentVersionSchema = new mongoose.Schema<DocumentVersion>({
    filePath:     { type: mongoose.SchemaTypes.String, required: true },
    fileName:     { type: mongoose.SchemaTypes.String, required: true },
    documentType: { type: mongoose.SchemaTypes.String, required: true, enum: ["learning_agreement","transcript_of_records"] },
    versionNumber:{ type: mongoose.SchemaTypes.Number, required: true, default: 1 },
    uploadedBy:   { type: mongoose.SchemaTypes.ObjectId, ref: "User", required: true },
    uploadedAt:   { type: mongoose.SchemaTypes.Date, default: Date.now },
});

const laReviewSchema = new mongoose.Schema<LAReview>({
    documentVersionId: { type: mongoose.SchemaTypes.ObjectId, required: true },
    decision:          { type: mongoose.SchemaTypes.String, required: true, enum: ["pending","approved","rejected"] },
    motivation:        {
        type: mongoose.SchemaTypes.String,
        required: function(this: LAReview) { return this.decision === "rejected"; }
    },
    reviewedBy:        { type: mongoose.SchemaTypes.ObjectId, ref: "User", required: false },
    reviewedAt:        { type: mongoose.SchemaTypes.Date, default: Date.now },
});

const laModificationSchema = new mongoose.Schema<LAModification>({
    description:          { type: mongoose.SchemaTypes.String, required: true },
    status:              { type: mongoose.SchemaTypes.String, enum: ["pending","approved","rejected"], default: "pending" },
    newDocumentVersionId:{ type: mongoose.SchemaTypes.ObjectId, required: true },
    // snapshot salvato come Mixed per poter ripristinare le mappature precedenti (con il loro _id) così come erano
    previousExamMappings:{ type: [mongoose.SchemaTypes.Mixed], default: [] } as any,
    proposedBy:          { type: mongoose.SchemaTypes.ObjectId, ref: "User", required: true },
    proposedAt:          { type: mongoose.SchemaTypes.Date, default: Date.now },
    reviewedBy:          { type: mongoose.SchemaTypes.ObjectId, ref: "User", required: false },
    reviewedAt:          { type: mongoose.SchemaTypes.Date, required: false },
    motivation:          {
        type: mongoose.SchemaTypes.String,
        required: function(this: LAModification) { return this.status === "rejected"; }
    },
});

// schema principale della collezione MobilityApplication
function getSchema(): mongoose.Schema<MobilityApplication> {
    const schema = new mongoose.Schema<MobilityApplication>({
        student:         { type: mongoose.SchemaTypes.ObjectId, ref: "User",            required: true },
        coordinator:     { type: mongoose.SchemaTypes.ObjectId, ref: "User",            required: true },
        hostInstitution: { type: mongoose.SchemaTypes.ObjectId, ref: "HostInstitution", required: true },

        academicYear:   { type: mongoose.SchemaTypes.String, required: true },
        mobilityPeriod: { type: mongoose.SchemaTypes.String, required: true, enum: ["first_semester","second_semester","full_year"] },
        status:         { type: mongoose.SchemaTypes.String, required: true, default: "created",
                            enum: [
                                "created",
                                "waiting_for_la_approval",
                                "learning_agreement_approved",
                                "pre_departure_completed",
                                "mobility_in_progress",
                                "under_exam_recognition",
                                "exam_recognition_completed",
                                "closed",
                                "canceled"
                            ]
                        },
        examMappings:     { type: [examMappingSchema],     default: [] },
        documentVersions: { type: [documentVersionSchema], default: [] },
        laReviews:        { type: [laReviewSchema],        default: [] },
        laModifications:  { type: [laModificationSchema],  default: [] },

        preDepartureCompletedAt: { type: mongoose.SchemaTypes.Date,     required: false },
        preDepartureCompletedBy: { type: mongoose.SchemaTypes.ObjectId, ref: "User", required: false },

        actualArrivalDate:   { type: mongoose.SchemaTypes.Date, required: false },
        actualDepartureDate: { type: mongoose.SchemaTypes.Date, required: false },

        closedAt: { type: mongoose.SchemaTypes.Date,     required: false },
        closedBy: { type: mongoose.SchemaTypes.ObjectId, ref: "User", required: false },

        canceledAt:   { type: mongoose.SchemaTypes.Date,     required: false },
        canceledBy:   { type: mongoose.SchemaTypes.ObjectId, ref: "User", required: false },
        cancelReason: { type: mongoose.SchemaTypes.String,   required: false },

    });

    return schema;
}

// pattern singleton per il model della collezione MobilityApplication
let mobilityApplicationModel: mongoose.Model<MobilityApplication> | undefined;

// restituisce il Model Mongoose
export function getModel(): mongoose.Model<MobilityApplication> {
    if (!mobilityApplicationModel) {
        mobilityApplicationModel = mongoose.model('MobilityApplication', getSchema());
    }
    return mobilityApplicationModel;
}


// crea un nuovo documento MobilityApplication (non ancora salvato)
export function newMobilityApplication(data: {
    student:         mongoose.Types.ObjectId,
    coordinator:     mongoose.Types.ObjectId,
    hostInstitution: mongoose.Types.ObjectId,
    academicYear:    string,
    mobilityPeriod:  MobilityPeriod,
    status?:         ApplicationStatus,
    notes?:          string,
}): MobilityApplication {
    let _model = getModel();
    let mobilityApplication = new _model(data);
    return mobilityApplication;
}

// controlla se un oggetto è una MobilityApplication (usato nei controlli di tipo nelle rotte)
export function isApplication(arg: any): arg is MobilityApplication {
    return arg && arg.student && arg.coordinator && arg.hostInstitution && arg.academicYear && arg.mobilityPeriod && arg.status;
}

// dice se l'ultima versione del LA risulta approvata
export function isLatestLAApproved(application: MobilityApplication): boolean {
    const latestLADocument = application.documentVersions
        .filter((doc) => doc.documentType === "learning_agreement")
        .sort((a, b) => b.versionNumber - a.versionNumber)[0];

    if (!latestLADocument) {
        return false;
    }

    const reviewForLatestLA = application.laReviews
        .filter((review) =>
            review.documentVersionId.toString() === latestLADocument._id.toString()
        )
        .sort((a, b) => {
            const aTime = a.reviewedAt ? new Date(a.reviewedAt).getTime() : 0;
            const bTime = b.reviewedAt ? new Date(b.reviewedAt).getTime() : 0;
            return bTime - aTime;
        })[0];

    return reviewForLatestLA?.decision === "approved";
}

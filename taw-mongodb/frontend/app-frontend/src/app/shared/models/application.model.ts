import { User } from './user.model';

export type MobilityPeriod = 'first_semester' | 'second_semester' | 'full_year';
export type ReviewDecision = 'pending' | 'approved' | 'rejected';
export type DocumentType = 'learning_agreement' | 'transcript_of_records';

export type ApplicationStatus =
  | 'created'
  | 'waiting_for_la_approval'
  | 'learning_agreement_approved'
  | 'pre_departure_completed'
  | 'mobility_in_progress'
  | 'under_exam_recognition'
  | 'exam_recognition_completed'
  | 'closed'
  | 'canceled';

//Sotto-documenti

export interface HostInstitution {
  _id: string;
  name: string;
  country: string;
  city: string;
  website?: string; // Opzionale
}

export interface ExamMapping {
  _id: string;
  foreingCourseCode: string;
  foreingCourseTitle: string;
  foreingCourseCredits: number;
  homeCourseCode: string;
  homeCourseTitle: string;
  homeCourseCredits: number;
  gradeObtained?: string;
  examDate?: string; // Usiamo string per le date iso inviate dal JSON
  recognitionDecision: ReviewDecision;
  recognitionNote?: string;
  recognitionDate?: string;
  recognitionReviewedBy?: string;
}

export interface DocumentVersion {
  _id: string;
  filePath: string;
  fileName: string;
  documentType: DocumentType;
  versionNumber: number;
  uploadedBy: string | User; // l'endpoint /documents lo restituisce popolato con l'utente
  uploadedAt: string;
}

export interface LAReview {
  _id: string;
  documentVersionId: string;
  decision: ReviewDecision;
  motivation?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface LAModification {
  _id: string;
  description: string;
  status: ReviewDecision;
  newDocumentVersionId: string;
  previousExamMappings: ExamMapping[];
  proposedBy: string;
  proposedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  motivation?: string;
}

// Documento principale
export interface MobilityApplication {
  _id: string;
  student: User; // Può essere popolato con l'oggetto User o essere solo l'ID (string)
  coordinator: User;
  hostInstitution: HostInstitution;
  academicYear: string;
  mobilityPeriod: MobilityPeriod;
  status: ApplicationStatus;

  examMappings: ExamMapping[];
  documentVersions: DocumentVersion[];
  laReviews: LAReview[];
  laModifications: LAModification[];

  preDepartureCompletedAt?: string;
  preDepartureCompletedBy?: string;
  actualArrivalDate?: string;
  actualDepartureDate?: string;
  closedAt?: string;
  closedBy?: string;
  canceledAt?: string;
  canceledBy?: string;
  cancelReason?: string;
}

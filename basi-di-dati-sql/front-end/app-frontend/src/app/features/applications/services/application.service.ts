import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  DocumentVersion,
  ExamMapping,
  HostInstitution,
  LAModification,
  MobilityApplication,
} from '../../../shared/models/application.model';
import { User } from '../../../shared/models/user.model';

@Injectable({
  providedIn: 'root',
})
export class ApplicationService {
  private http = inject(HttpClient); // Iniettiamo HttpClient per poter fare richieste al server
  private apiUrl = 'http://localhost:8080/api'; // URL del backend

  // Per ottenere la lista delle applicazioni
  getApplications() {
    return this.http.get<MobilityApplication[]>(`${this.apiUrl}/applications`);
  }

  // Per ottenere la lista dei coordinatori accademici
  getCoordinators() {
    return this.http.get<{
      error: boolean;
      errormessage: string;
      users: User[];
    }>(`${this.apiUrl}/users?role=academic_coordinator`);
  }

  // Per ottenere la lista delle istituzioni partner
  getInstitutions() {
    return this.http.get<HostInstitution[]>(`${this.apiUrl}/institutions`);
  }

  // Per creare una nuova istituzione partner (solo staff Overseas)
  createInstitution(institutionData: { name: string; country: string; city: string; website?: string }) {
    return this.http.post<HostInstitution>(`${this.apiUrl}/institutions`, institutionData);
  }

  // Per eliminare un'istituzione partner (solo staff Overseas)
  deleteInstitution(institutionId: string) {
    return this.http.delete<HostInstitution>(`${this.apiUrl}/institutions/${institutionId}`);
  }

  // Per creare un nuova pratica di trasferimento
  createApplication(applicationData: any) {
    return this.http.post<{ error: boolean; errormessage: string; id: string }>(
      `${this.apiUrl}/applications`,
      applicationData,
    );
  }

  // Per recuperare una pratica
  getApplicationById(id: string) {
    return this.http.get<MobilityApplication>(
      `${this.apiUrl}/applications/${id}`,
    );
  }

  // Per ottenere lo storico dei documenti caricati (LA + ToR, con versioni e date)
  getDocuments(applicationId: string) {
    return this.http.get<{
      error: boolean;
      errormessage: string;
      documents: DocumentVersion[];
    }>(`${this.apiUrl}/applications/${applicationId}/documents`);
  }

  // Per caricare un documento
  uploadDocument(applicationId: string, file: File) {
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post<{
      error: boolean;
      errormessage: string;
      application: MobilityApplication;
    }>(
      `${this.apiUrl}/applications/${applicationId}/learning_agreement`,
      formData,
    );
  }

  // Per visualizzare il documento
  viewDocument(applicationId: string) {
    return this.http.get(
      `${this.apiUrl}/applications/${applicationId}/learning_agreement`,
      {
        responseType: 'blob',
      },
    );
  }

  // Per aggiungere un esame alla pratica
  addExam(applicationId: string, examData: any){
    return this.http.post<{ error: boolean, errormessage: string, examMappings: ExamMapping[] }>(
      `${this.apiUrl}/applications/${applicationId}/exams`,
      examData
    )
  }

  // Per modificare un esame della pratica (solo prima della partenza)
  updateExam(applicationId: string, examId: string, examData: any){
    return this.http.patch<{ error: boolean, errormessage: string, examMappings: ExamMapping[] }>(
      `${this.apiUrl}/applications/${applicationId}/exams/${examId}`,
      examData
    )
  }

  // Per eliminare un esame della pratica (solo prima della partenza)
  deleteExam(applicationId: string, examId: string){
    return this.http.delete<{ error: boolean, errormessage: string, examMappings: ExamMapping[] }>(
      `${this.apiUrl}/applications/${applicationId}/exams/${examId}`
    )
  }

  // Per approvare o rifiutare il learning agreement
  reviewLearningAgreement(applicationId: string, decision: string, motivation: string = ''){
    return this.http.patch<{ error: boolean, errormessage: string, application: MobilityApplication }>(
      `${this.apiUrl}/applications/${applicationId}/learning_agreement/review`,
      { decision, motivation }
    )
  }

  // Metodo per approvare o rifiutre un singolo esame
  reviewExam(applicationId: string, examId: string, decision: string, recognitionNote: string = ''){
    return this.http.patch<{ error: boolean, errormessage: string, exam: ExamMapping, applicationStatus: string }>(
      `${this.apiUrl}/applications/${applicationId}/exams/${examId}/approve`,
      { recognitionDecision: decision, recognitionNote }
    );
  }

  // Per cancellare la pratica
  cancelApplication(applicationId: string, cancelReason: string){
    return this.http.patch<{ error: boolean, errormessage: string, application: MobilityApplication }>(
      `${this.apiUrl}/applications/${applicationId}/cancel`,
      { cancelReason }
    )
  }

  // Per chiudere la pratica
  closeApplication(applicationId: string){
    return this.http.patch<{ error: boolean, errormessage: string, application: MobilityApplication }>(
      `${this.apiUrl}/applications/${applicationId}/close`,
      {}
    )
  }

  // Per proporre modifiche al learning agreement da parte dello studente
  proposeModification(applicationId: string, description: string, learningAgreement: File, examMappings: ExamMapping[]){
    const formData = new FormData();
    formData.append('file', learningAgreement);
    formData.append('description', description);
    formData.append('examMappings', JSON.stringify(examMappings));

    return this.http.post<{ error: boolean, errormessage: string, application: MobilityApplication }>(
      `${this.apiUrl}/applications/${applicationId}/learning_agreement/modifications`,
      formData
    )
  }

  // FASE PRE-PARTENZA: l'ufficio Overseas segna la fase pre-partenza come completata
  markPreDeparture(applicationId: string){
    return this.http.patch<{ error: boolean, errormessage: string, application: MobilityApplication }>(
      `${this.apiUrl}/applications/${applicationId}/pre-departure`,
      {}
    )
  }

  // DURANTE LA MOBILITÀ: lo studente inserisce le date effettive di arrivo e partenza
  // Nota: questa rotta del backend restituisce direttamente l'oggetto application aggiornato
  updateDates(applicationId: string, actualArrivalDate: string, actualDepartureDate: string){
    const body: any = {};
    if (actualArrivalDate)   body.actualArrivalDate   = actualArrivalDate;
    if (actualDepartureDate) body.actualDepartureDate = actualDepartureDate;

    return this.http.patch<MobilityApplication>(
      `${this.apiUrl}/applications/${applicationId}/dates`,
      body
    )
  }

  // MODIFICHE LA: il coordinatore ottiene la lista delle proposte di modifica
  getModifications(applicationId: string){
    return this.http.get<{ error: boolean, errormessage: string, laModifications: LAModification[] }>(
      `${this.apiUrl}/applications/${applicationId}/learning_agreement/modifications`
    )
  }

  // MODIFICHE LA: il coordinatore approva o rifiuta una proposta di modifica
  // In caso di rifiuto il backend ripristina gli esami precedenti e il LA precedente
  reviewModification(applicationId: string, modId: string, decision: string, motivation: string = ''){
    return this.http.patch<{ error: boolean, errormessage: string, application: MobilityApplication }>(
      `${this.apiUrl}/applications/${applicationId}/learning_agreement/modifications/${modId}/review`,
      { decision, motivation }
    )
  }

  // DOPO IL RIENTRO: lo studente carica il Transcript of Records
  uploadTranscript(applicationId: string, file: File){
    const formData = new FormData();
    formData.append('file', file);

    return this.http.post<{ error: boolean, errormessage: string, application: MobilityApplication }>(
      `${this.apiUrl}/applications/${applicationId}/transcript`,
      formData
    )
  }

  // DOPO IL RIENTRO: visualizza il Transcript of Records
  viewTranscript(applicationId: string){
    return this.http.get(
      `${this.apiUrl}/applications/${applicationId}/transcript`,
      { responseType: 'blob' }
    )
  }

  // DOPO IL RIENTRO: lo studente inserisce voto e data di un esame sostenuto
  updateExamGrade(applicationId: string, examId: string, gradeObtained: string, examDate: string){
    return this.http.patch<{ error: boolean, errormessage: string, exam: ExamMapping }>(
      `${this.apiUrl}/applications/${applicationId}/exams/${examId}/grade`,
      { gradeObtained, examDate }
    )
  }

}

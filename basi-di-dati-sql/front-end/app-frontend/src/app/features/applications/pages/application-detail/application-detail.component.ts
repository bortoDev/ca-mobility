import { Component, inject, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router'; // Strumento per leggere l'URL
import { ApplicationService } from '../../services/application.service'; // Il nostro servizio per le application
import {
  MobilityApplication,
  ExamMapping,
  ApplicationStatus,
  LAModification,
  DocumentVersion,
} from '../../../../shared/models/application.model'; // Il modello per le application
import {
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { AuthService } from '../../../../core/services/auth.service'; // Per gestire i permessi in base al ruolo
import { ModificationFormComponent } from './modification-form/modification-form.component'; // Componente per proporre modifiche al LA
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-application-detail',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    ModificationFormComponent,
  ],
  templateUrl: './application-detail.component.html',
  styleUrl: './application-detail.component.css',
})
export class ApplicationDetailComponent implements OnInit {
  private route = inject(ActivatedRoute); // Per leggere i parametri dall'URL
  private appService = inject(ApplicationService); // Per comunicare con il backend
  private fb = inject(FormBuilder); // Per costruire il form
  private authService = inject(AuthService); // Per gestire i permessi

  application: MobilityApplication | null = null; // Variabile per salvare la pratica una volta scaricata dal server
  applicationId: string | null = null;

  // Variabile per conservare temporaneamonete il file caricato dall'utente
  selectedFile: File | null = null;

  currentUserRole: string | null = null; // Variabile per salvare il ruolo dell'utente loggato
  reviewMotivation: string = ''; // Variabile per conservare la motivazione di approvazione/rifiuto inserita dal professore
  reviewError: string | null = null; // Variabile per mostrare eventuali errori nella fase di review del LA

  // Dizionario per salvare le note per la review di ogni esame
  examNotes: { [examId: string]: string } = {}; // La chiave è l'id dell'esame
  examReviewError: string | null = null; // Variabile per mostrare eventuali errori nella fase di review degli esami

  // PRIMA DELLA PARTENZA: modifica/eliminazione di un esame (studente)
  editingExamId: string | null = null; // id dell'esame attualmente in modifica (null = nessuno)
  editExamData: any = {}; // copia temporanea dei campi dell'esame in modifica
  examEditError: string | null = null;

  // Variabili per la cancellazione e chiusura della pratica
  cancelReasonInput: string = '';
  actionError: string | null = null; // Variabile per mostrare eventuali errori nella fase di cancellazione o chiusura della pratica

  // DURANTE LA MOBILITÀ: date effettive di arrivo e partenza
  arrivalDateInput: string = '';
  departureDateInput: string = '';
  datesError: string | null = null;
  datesSuccess: string | null = null;

  // DOPO IL RIENTRO: Transcript of Records
  selectedTranscriptFile: File | null = null;
  transcriptError: string | null = null;

  // DOPO IL RIENTRO: voti e date degli esami inseriti dallo studente
  // Le chiavi sono l'id dell'esame
  examGradeInputs: { [examId: string]: string } = {};
  examDateInputs: { [examId: string]: string } = {};
  examGradeError: string | null = null;
  examGradeSuccess: string | null = null;

  // MODIFICHE LA: proposte di modifica viste dal coordinatore
  modifications: LAModification[] = [];
  modificationMotivation: string = ''; // Motivazione per il rifiuto di una modifica
  modificationError: string | null = null;

  // STORICO DOCUMENTI: tutte le versioni di LA e ToR con data di caricamento
  documents: DocumentVersion[] = [];
  showDocumentsHistory: boolean = false; // mostra/nasconde la card dello storico

  // PRE-PARTENZA / chiusura: errori azioni dello staff Overseas
  preDepartureError: string | null = null;

  // Form per l'esame
  examForm: FormGroup;

  constructor() {
    this.examForm = this.fb.group({
      foreingCourseCode: ['', Validators.required],
      foreingCourseTitle: ['', Validators.required],
      foreingCourseCredits: ['', [Validators.required, Validators.min(1)]],
      homeCourseCode: ['', Validators.required],
      homeCourseTitle: ['', Validators.required],
      homeCourseCredits: ['', [Validators.required, Validators.min(1)]],
    });
  }

  ngOnInit() {
    // Recupero subito il ruolo dell'utente
    this.authService.getProfile().subscribe({
      next: (res) => {
        this.currentUserRole = res.user.role;
      },
      error: (err) => {
        console.error('Error fetching user profile:', err);
      },
    });

    // Leggo il parametro id dall'URL
    this.applicationId = this.route.snapshot.paramMap.get('id');

    if (this.applicationId) {
      this.loadApplicationDetails();
    }
  }

  // Funzione per caricare i dettagli della pratica dal server
  loadApplicationDetails() {
    if (this.applicationId) {
      // Se l'id esiste chiedo al server i dati completi
      this.appService.getApplicationById(this.applicationId).subscribe({
        next: (data) => {
          this.application = data;
          console.log('Application data:', this.application);

          // Pre-compilo i campi voto/data con quanto già presente sugli esami
          this.examGradeInputs = {};
          this.examDateInputs = {};
          this.application.examMappings?.forEach((exam) => {
            if (exam._id) {
              this.examGradeInputs[exam._id] = exam.gradeObtained ?? '';
              // La data arriva in formato ISO, la converto in yyyy-MM-dd per l'input date
              this.examDateInputs[exam._id] = exam.examDate
                ? exam.examDate.substring(0, 10)
                : '';
            }
          });

          // Pre-compilo le date di arrivo/partenza con quelle già registrate
          this.arrivalDateInput = this.application.actualArrivalDate
            ? this.application.actualArrivalDate.substring(0, 10)
            : '';
          this.departureDateInput = this.application.actualDepartureDate
            ? this.application.actualDepartureDate.substring(0, 10)
            : '';

          // Carico anche le proposte di modifica al LA (servono soprattutto al coordinatore)
          this.loadModifications();

          // E lo storico dei documenti caricati (LA + ToR con versioni e date)
          this.loadDocuments();
        },
        error: (err) => {
          console.error('Error fetching application:', err);
        },
      });
    }
  }

  // Carica la lista delle proposte di modifica al Learning Agreement
  loadModifications() {
    if (!this.applicationId) return;
    this.appService.getModifications(this.applicationId).subscribe({
      next: (res) => {
        this.modifications = res.laModifications || [];
      },
      error: (err) => {
        console.error('Error fetching modifications:', err);
      },
    });
  }

  // Carica lo storico dei documenti (LA + ToR) con versioni, nomi e date di caricamento
  loadDocuments() {
    if (!this.applicationId) return;
    this.appService.getDocuments(this.applicationId).subscribe({
      next: (res) => {
        this.documents = res.documents || [];
      },
      error: (err) => {
        console.error('Error fetching documents history:', err);
      },
    });
  }

  // Nome leggibile dell'utente che ha caricato un documento (l'endpoint lo restituisce popolato)
  getUploaderName(uploadedBy: DocumentVersion['uploadedBy']): string {
    if (uploadedBy && typeof uploadedBy === 'object') {
      return `${uploadedBy.name} ${uploadedBy.surname}`;
    }
    return '—';
  }

  // Restituisce la proposta di modifica attualmente in attesa di revisione (se esiste)
  getPendingModification(): LAModification | null {
    return this.modifications.find((m) => m.status === 'pending') || null;
  }

  // Indica se la pratica ha almeno un Learning Agreement caricato
  hasLearningAgreement(): boolean {
    return !!this.application?.documentVersions?.some(
      (d) => d.documentType === 'learning_agreement',
    );
  }

  // Indica se la pratica ha un Transcript of Records caricato
  hasTranscript(): boolean {
    return !!this.application?.documentVersions?.some(
      (d) => d.documentType === 'transcript_of_records',
    );
  }

  // Funzione che cattura il file selezionato dall'utente
  onFileSelected(event: any) {
    const file: File = event.target.files[0];
    if (file) {
      // Se è stato selezionato un file, lo salvo nella variabile
      this.selectedFile = file;
    }
  }

  // Funzione che invia il file al server
  uploadLA() {
    if (this.selectedFile && this.applicationId) {
      this.appService
        .uploadDocument(this.applicationId, this.selectedFile)
        .subscribe({
          next: () => {
            console.log('File uploaded successfully');
            this.selectedFile = null; // Svuoto la variabile
            // Ricarico la pratica completa e popolata dal server (evita dati incompleti)
            this.loadApplicationDetails();
          },
          error: (err) => {
            console.error('Error uploading file:', err);
          },
        });
    }
  }

  // Funzione per visualizzare il learning agreement nel browser
  viewLA() {
    if (!this.applicationId) return;
    // Apro subito la nuova scheda (è dentro al gesto del click, così il browser
    // non la blocca come popup), poi la riempio con il PDF appena scaricato.
    const win = window.open('', '_blank');
    this.appService.viewDocument(this.applicationId).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        if (win) win.location.href = url;
        else window.open(url, '_blank');
      },
      error: (err) => {
        if (win) win.close();
        console.error('Error opening file:', err);
      },
    });
  }

  // Funzione per aggiungere un esame alla pratica
  addExam() {
    if (this.applicationId && this.examForm.valid) {
      this.appService
        .addExam(this.applicationId, this.examForm.value)
        .subscribe({
          next: (res) => {
            console.log('Exam added successfully');

            // Aggiorno solo la lista esami con quella restituita dal server
            if (this.application) {
              this.application.examMappings = res.examMappings;
            }

            // Svuoto i campi del form cosi lo studente puo inserirne unaltro
            this.examForm.reset();
          },
          error: (err) => {
            console.error('Error adding exam:', err);
          },
        });
    }
  }

  // Avvia la modifica di un esame: copio i valori attuali nei campi temporanei
  startEditExam(exam: ExamMapping) {
    this.editingExamId = exam._id;
    this.examEditError = null;
    this.editExamData = {
      foreingCourseCode: exam.foreingCourseCode,
      foreingCourseTitle: exam.foreingCourseTitle,
      foreingCourseCredits: exam.foreingCourseCredits,
      homeCourseCode: exam.homeCourseCode,
      homeCourseTitle: exam.homeCourseTitle,
      homeCourseCredits: exam.homeCourseCredits,
    };
  }

  // Annulla la modifica in corso
  cancelEditExam() {
    this.editingExamId = null;
    this.editExamData = {};
    this.examEditError = null;
  }

  // Salva la modifica di un esame (solo prima della partenza)
  saveEditExam(exam: ExamMapping) {
    if (!this.applicationId || !exam._id) return;
    this.examEditError = null;

    const d = this.editExamData;
    if (
      !d.foreingCourseCode ||
      !d.foreingCourseTitle ||
      !d.foreingCourseCredits ||
      !d.homeCourseCode ||
      !d.homeCourseTitle ||
      !d.homeCourseCredits
    ) {
      this.examEditError = 'All exam fields are required';
      return;
    }
    // i crediti non possono essere zero o negativi
    if (Number(d.foreingCourseCredits) <= 0 || Number(d.homeCourseCredits) <= 0) {
      this.examEditError = 'Credits must be greater than zero';
      return;
    }

    this.appService.updateExam(this.applicationId, exam._id, this.editExamData).subscribe({
      next: (res) => {
        if (this.application) {
          this.application.examMappings = res.examMappings;
        }
        this.editingExamId = null;
        this.editExamData = {};
      },
      error: (err) => {
        this.examEditError =
          err.error?.errormessage || 'Error while updating the exam';
        console.error('Error updating exam:', err);
      },
    });
  }

  // Elimina un esame dalla mappatura (solo prima della partenza)
  deleteExamMapping(exam: ExamMapping) {
    if (!this.applicationId || !exam._id) return;
    this.examEditError = null;

    this.appService.deleteExam(this.applicationId, exam._id).subscribe({
      next: (res) => {
        if (this.application) {
          this.application.examMappings = res.examMappings;
        }
      },
      error: (err) => {
        this.examEditError =
          err.error?.errormessage || 'Error while deleting the exam';
        console.error('Error deleting exam:', err);
      },
    });
  }

  // Funzione per approvare o rifiutare il learning agreement
  reviewLA(decision: 'approved' | 'rejected') {
    if (!this.applicationId) return;

    // Se rifiuta la documentazione, la motivazione è obbligatoria
    if (decision === 'rejected' && !this.reviewMotivation.trim()) {
      this.reviewError = 'Mandatory justification in case of refusal';
      return;
    }

    this.reviewError = null; // Pulisco eventuali errori precedenti

    this.appService
      .reviewLearningAgreement(
        this.applicationId,
        decision,
        this.reviewMotivation,
      )
      .subscribe({
        next: () => {
          console.log('Learning Agreement reviewed successfully');
          this.reviewMotivation = ''; // Pulisco il campo della motivazione
          this.loadApplicationDetails(); // Ricarico la pratica completa e popolata
        },
        error: (err) => {
          this.reviewError = 'Error from server: ' + err.message;
          console.error('Error reviewing Learning Agreement:', err);
        },
      });
  }

  // Funzione per approvare o rifiutare un singolo esame
  reviewSingleExam(exam: ExamMapping, decision: 'approved' | 'rejected') {
    if (!this.applicationId || !exam._id) return;

    // Pesco la nota specifica per questa riga se non c'è metto una stringa vuota
    const note = this.examNotes[exam._id] || '';

    if (decision === 'rejected' && !note.trim()) {
      this.examReviewError = 'Mandatory justification in case of refusal';
      return;
    }

    this.examReviewError = null; // Pulisco eventuali errori precedenti

    this.appService
      .reviewExam(this.applicationId, exam._id, decision, note)
      .subscribe({
        next: (res) => {
          console.log('Exam reviewed successfully');

          if (this.application) {
            // Trovo la riga dell'esame vecchio e la sostituisco con quella del server
            const index = this.application.examMappings.findIndex(
              (e) => e._id === exam._id,
            );
            if (index !== -1) {
              this.application.examMappings[index] = res.exam;
            }

            // Aggiorno anche lo stato generale della pratica
            this.application.status =
              res.applicationStatus as ApplicationStatus;
          }

          this.examNotes[exam._id] = ''; // Pulisco il campo della nota per questo esame
        },
        error: (err) => {
          this.examReviewError = 'Error from server' + err.message;
          console.error('Error reviewing exam:', err);
        },
      });
  }

  // Funzione per cancellare la pratica
  cancelApp() {
    if (!this.applicationId) return;

    this.actionError = null; // Pulisco eventuali errori precedenti

    if (!this.cancelReasonInput.trim()) {
      this.actionError = 'Reason for cancellation is required';
      return;
    }

    this.actionError = null; // Pulisco eventuali errori precedenti

    this.appService
      .cancelApplication(this.applicationId, this.cancelReasonInput)
      .subscribe({
        next: () => {
          console.log('Application cancelled successfully');
          this.cancelReasonInput = ''; // Pulisco il campo della motivazione
          this.loadApplicationDetails(); // Ricarico la pratica completa e popolata
        },
        error: (err) => {
          this.actionError = 'Error from server' + err.message;
          console.error('Error cancelling application:', err);
        },
      });
  }

  // Funzione per chiudere positivamente la pratica
  closeApp() {
    if (!this.applicationId) return;

    this.actionError = null; // Pulisco eventuali errori precedenti

    this.appService.closeApplication(this.applicationId).subscribe({
      next: () => {
        console.log('Application closed successfully');
        this.loadApplicationDetails(); // Ricarico la pratica completa e popolata
      },
      error: (err) => {
        this.actionError = 'Error from server' + err.message;
        console.error('Error closing application:', err);
      },
    });
  }

  // Funzione per aggiornare l'applicatio per la modifica dal file modification-form.component.ts
  onApplicationUpdated() {
    // Dopo una proposta di modifica dal componente figlio, ricarico la pratica completa
    // e popolata (loadApplicationDetails ricarica anche lo storico delle modifiche)
    this.loadApplicationDetails();
  }

  // FASE PRE-PARTENZA (staff Overseas)
  // L'ufficio Overseas controlla la pratica e registra che la fase pre-partenza è completata
  markPreDeparture() {
    if (!this.applicationId) return;
    this.preDepartureError = null;

    this.appService.markPreDeparture(this.applicationId).subscribe({
      next: () => {
        console.log('Pre-departure marked as completed');
        this.loadApplicationDetails(); // Ricarico la pratica completa e popolata
      },
      error: (err) => {
        this.preDepartureError =
          err.error?.errormessage || 'Error while completing the pre-departure phase';
        console.error('Error marking pre-departure:', err);
      },
    });
  }

  // DURANTE LA MOBILITÀ (studente)
  // Lo studente inserisce le date effettive di arrivo e partenza
  saveDates() {
    if (!this.applicationId) return;
    this.datesError = null;
    this.datesSuccess = null;

    if (!this.arrivalDateInput && !this.departureDateInput) {
      this.datesError = 'Please provide at least one date';
      return;
    }

    // L'arrivo non può essere successivo alla partenza
    if (
      this.arrivalDateInput &&
      this.departureDateInput &&
      new Date(this.arrivalDateInput).getTime() >
        new Date(this.departureDateInput).getTime()
    ) {
      this.datesError = 'Arrival date cannot be after departure date';
      return;
    }

    this.appService
      .updateDates(this.applicationId, this.arrivalDateInput, this.departureDateInput)
      .subscribe({
        next: () => {
          console.log('Dates updated successfully');
          this.datesSuccess = 'Dates saved successfully';
          setTimeout(() => (this.datesSuccess = null), 4000);
          this.loadApplicationDetails(); // Ricarico la pratica completa e popolata
        },
        error: (err) => {
          this.datesError =
            err.error?.errormessage || 'Error while saving the dates';
          console.error('Error updating dates:', err);
        },
      });
  }

  // DOPO IL RIENTRO (studente)
  // Cattura il file del Transcript of Records selezionato
  onTranscriptSelected(event: any) {
    const file: File = event.target.files[0];
    if (file) {
      this.selectedTranscriptFile = file;
    }
  }

  // Lo studente carica il Transcript of Records
  uploadTranscript() {
    if (!this.applicationId || !this.selectedTranscriptFile) return;
    this.transcriptError = null;

    this.appService
      .uploadTranscript(this.applicationId, this.selectedTranscriptFile)
      .subscribe({
        next: () => {
          console.log('Transcript uploaded successfully');
          this.selectedTranscriptFile = null;
          // Ricarico la pratica completa e popolata (ri-popola anche i campi voto/data)
          this.loadApplicationDetails();
        },
        error: (err) => {
          this.transcriptError =
            err.error?.errormessage || 'Error while uploading the Transcript of Records';
          console.error('Error uploading transcript:', err);
        },
      });
  }

  // Visualizza il Transcript of Records nel browser
  viewTranscript() {
    if (!this.applicationId) return;
    // Stessa logica di viewLA: apro la scheda subito per evitare il blocco popup
    const win = window.open('', '_blank');
    this.appService.viewTranscript(this.applicationId).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        if (win) win.location.href = url;
        else window.open(url, '_blank');
      },
      error: (err) => {
        if (win) win.close();
        console.error('Error opening transcript:', err);
      },
    });
  }

  // Lo studente inserisce/aggiorna voto e data di un esame sostenuto
  saveExamGrade(exam: ExamMapping) {
    if (!this.applicationId || !exam._id) return;
    this.examGradeError = null;
    this.examGradeSuccess = null;

    const grade = this.examGradeInputs[exam._id] || '';
    const date = this.examDateInputs[exam._id] || '';

    if (!grade.trim() || !date) {
      this.examGradeError = 'Grade and exam date are both required';
      return;
    }

    this.appService
      .updateExamGrade(this.applicationId, exam._id, grade, date)
      .subscribe({
        next: (res) => {
          console.log('Exam grade saved successfully');
          if (this.application) {
            const index = this.application.examMappings.findIndex(
              (e) => e._id === exam._id,
            );
            if (index !== -1) {
              this.application.examMappings[index] = res.exam;
            }
          }
          // messaggio di conferma per lo studente
          this.examGradeSuccess = `Grade saved for ${exam.foreingCourseTitle}`;
          setTimeout(() => (this.examGradeSuccess = null), 4000);
        },
        error: (err) => {
          this.examGradeError =
            err.error?.errormessage || 'Error while saving the grade';
          console.error('Error saving exam grade:', err);
        },
      });
  }

  // MODIFICHE LA (coordinatore)
  // Il coordinatore approva o rifiuta una proposta di modifica al Learning Agreement
  reviewModification(modId: string, decision: 'approved' | 'rejected') {
    if (!this.applicationId) return;
    this.modificationError = null;

    if (decision === 'rejected' && !this.modificationMotivation.trim()) {
      this.modificationError = 'Mandatory justification in case of refusal';
      return;
    }

    this.appService
      .reviewModification(
        this.applicationId,
        modId,
        decision,
        this.modificationMotivation,
      )
      .subscribe({
        next: () => {
          console.log('Modification reviewed successfully');
          this.modificationMotivation = '';
          this.loadApplicationDetails(); // Ricarico la pratica completa e popolata + storico modifiche
        },
        error: (err) => {
          this.modificationError =
            err.error?.errormessage || 'Error while reviewing the modification';
          console.error('Error reviewing modification:', err);
        },
      });
  }
}

import {
  Component,
  inject,
  Input,
  Output,
  EventEmitter,
  OnInit,
  OnChanges,
  SimpleChanges,
} from '@angular/core';
import {
  ExamMapping,
  MobilityApplication,
} from '../../../../../shared/models/application.model';
import { ApplicationService } from '../../../services/application.service';
import { FormsModule } from '@angular/forms';
@Component({
  selector: 'app-modification-form',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './modification-form.component.html',
  styleUrl: './modification-form.component.css',
})
export class ModificationFormComponent implements OnInit, OnChanges {
  private appService = inject(ApplicationService); // Per comunicare con il backend

  @Input() application: MobilityApplication | null = null; // Ricevo l'application da modificare come input dal componente padre
  @Input() applicationId: string | null = null;

  @Output() applicationUpdated = new EventEmitter<MobilityApplication>(); // Emittente per notificare al componente padre che l'application è stata aggiornata

  // Variabili per la proposta di modifica
  description: string = '';
  modifiedLAFile: File | null = null;
  examMappings: ExamMapping[] = [];
  errorModification: string | null = null; // Variabile per mostrare eventuali errori nella fase di proposta di modifica
  successModification: string | null = null; // Variabile per mostrare un messaggio di successo nella fase di proposta di modifica

  //Variabile per salvare l'indice dell'esame da modificare
  editingRowIndex: number | null = null;

  ngOnInit() {
    this.refreshExamsCopy();
  }

  // se il padre ricarica la pratica (es. dopo una review), riallineo la copia locale
  ngOnChanges(changes: SimpleChanges) {
    if (changes['application'] && !changes['application'].firstChange) {
      this.refreshExamsCopy();
    }
  }

  // crea una copia profonda della mappatura attuale, su cui lo studente lavora
  private refreshExamsCopy() {
    if (this.application?.examMappings) {
      this.examMappings = JSON.parse(
        JSON.stringify(this.application.examMappings),
      ); // JSON.parse(JSON.stringify(...)) è un trucco per fare una copia profonda dell'array
    }
  }

  // Funzione per cancellare le modifiche in corso e tornare alla visualizzazione normale dell'esame
  cancelEditingExam() {
    if (this.editingRowIndex !== null && this.application) {
      if (this.examMappings[this.editingRowIndex]._id === '') {
        // Se l'esame in modifica è un nuovo esame (id vuoto) lo rimuovo dalla lista degli esami proposta
        this.examMappings.splice(this.editingRowIndex, 1);
      } else {
        const originalExam =
          this.application.examMappings[this.editingRowIndex];
        this.examMappings[this.editingRowIndex] = JSON.parse(
          JSON.stringify(originalExam),
        ); // Ripristino i dati originali dell'esame in modifica
      }

      this.stopEditingExam(); // Esco dalla modalità di modifica
    }
  }

  // Funzione per iniziare la modifica di un esame, riceve l'indice dell'esame da modificare
  startEditingExam(index: number) {
    this.editingRowIndex = index; // Salvo l'indice dell'esame da modificare cosi so quale riga mostrare in modalità di modifica
  }

  // Funzione per annullare la modifica di un esame
  stopEditingExam() {
    this.editingRowIndex = null; // Resetto l'indice dell'esame da modificare cosi nessuna riga sarà in modalità di modifica
  }

  // Funzione per eliminare un esame
  removeExam(index: number) {
    this.examMappings.splice(index, 1); // Rimuovo l'esame dalla lista degli esami proposta
  }

  // Funzione per aggiungere un nuovo esame
  addExam() {
    this.examMappings.push({
      _id: '',
      foreingCourseCode: '',
      foreingCourseTitle: '',
      foreingCourseCredits: 0,
      homeCourseCode: '',
      homeCourseTitle: '',
      homeCourseCredits: 0,
      recognitionDecision: 'pending',
    });

    this.startEditingExam(this.examMappings.length - 1); // Metto in modalità di modifica l'ultima riga aggiunta cosi lo studente può subito inserire i dati del nuovo esame
  }

  // Funzione per catturare il file selezionato dall'utente
  onFileSelected(event: any) {
    const file: File = event.target.files[0];
    if (file) {
      // Se è stato selezionato un file, lo salvo nella variabile
      this.modifiedLAFile = file;
    }
  }

  // Funzione per proporre una modifica del learning agreement da parte dello studente
  submitModification() {
    if (!this.applicationId) return;

    this.errorModification = null; // Pulisco eventuali errori precedenti

    if (!this.description.trim()) {
      // trim serve per eliminare gli spazi bianchi all'inizio e alla fine della stringa
      this.errorModification = 'Description is required';
      return;
    }

    this.errorModification = null; // Pulisco eventuali errori precedenti

    if (!this.modifiedLAFile) {
      this.errorModification = 'Modified Learning Agreement file is required';
      return;
    }

    // Controllo che tutti i campi degli esami siano completi
    for (let exam of this.examMappings) {
      if (
        !exam.foreingCourseCode.trim() ||
        !exam.foreingCourseTitle.trim() ||
        exam.foreingCourseCredits <= 0 ||
        !exam.homeCourseCode.trim() ||
        !exam.homeCourseTitle.trim() ||
        exam.homeCourseCredits <= 0
      ) {
        this.errorModification =
          'Please fill out all fields and ensure credits are greater than 0 for every exam.';
        return;
      }
    }

    // creo una copia degli esami e rimuovo l'id se gli esami sono nuovi
    const cleanedExams = this.examMappings.map((exam) => {
      const examCopy = { ...exam }; // {...exam} è un modo per creare una copia superficiale dell'oggetto exam
      if (examCopy._id === '') {
        delete (examCopy as any)._id; // Tolgo l'ID fittizio per evitare l'errore 400 del database
      }
      return examCopy;
    });

    this.appService
      .proposeModification(
        this.applicationId,
        this.description,
        this.modifiedLAFile,
        cleanedExams,
      )
      .subscribe({
        next: (res) => {
          console.log('Modification proposed successfully');
          this.successModification = 'Modification proposed successfully';

          // setto un timer che pulisce il messaggio di successo da solo dopo 4 secondi
          setTimeout(() => {
            this.successModification = null;
          }, 4000);

          if (this.application) {
            this.applicationUpdated.emit(res.application); // Notifico al componente padre che l'application è stata aggiornata cosi lui può aggiornare la view

            this.description = ''; // Pulisco il campo della descrizione
            this.modifiedLAFile = null; // Pulisco il file caricato
            this.examMappings = []; // Svuoto la lista degli esami proposta cosi lo studente puo inserirne di nuovi se vuole
          }
        },
        error: (err) => {
          this.errorModification = 'Error from server' + err.message;
          console.error('Error proposing modification:', err);
        },
      });
  }
}

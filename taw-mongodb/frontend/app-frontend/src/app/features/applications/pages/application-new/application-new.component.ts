import { Component, inject, OnInit } from '@angular/core';
import { HostInstitution } from '../../../../shared/models/application.model';
import { User } from '../../../../shared/models/user.model';
import { ApplicationService } from '../../services/application.service';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

@Component({
  selector: 'app-application-new',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './application-new.component.html',
  styleUrl: './application-new.component.css',
})
export class ApplicationNewComponent implements OnInit {
  private appService = inject(ApplicationService);
  private fb = inject(FormBuilder);
  private router = inject(Router);

  coordinators: User[] = [];
  hostInstitutions: HostInstitution[] = [];

  // Lista di anni accademici validi proposti nel menu a tendina (niente testo libero)
  academicYears: string[] = [];

  submitError: string | null = null; // errore restituito dal server alla creazione

  // Il form
  applicationForm: FormGroup;

  constructor() {
    // genero gli anni accademici selezionabili: dall'anno scorso ai 3 successivi
    const currentYear = new Date().getFullYear();
    for (let y = currentYear - 1; y <= currentYear + 3; y++) {
      this.academicYears.push(`${y}/${y + 1}`);
    }
    const defaultYear = `${currentYear}/${currentYear + 1}`;

    // La mappatura esami NON fa parte della creazione (né backend né requisiti):
    // gli esami si aggiungono dopo, dalla pagina di dettaglio (POST /exams).
    this.applicationForm = this.fb.group({
      coordinator: ['', Validators.required],
      hostInstitution: ['', Validators.required],
      academicYear: [defaultYear, Validators.required],
      mobilityPeriod: ['', Validators.required],
    });
  }

  ngOnInit() {
    this.appService.getCoordinators().subscribe({
      next: (data) => {
        this.coordinators = data.users;
      },
      error: (err) => {
        console.error('Error while fetching coordinators:', err);
      },
    });

    this.appService.getInstitutions().subscribe({
      next: (data) => {
        this.hostInstitutions = data;
      },
      error: (err) => {
        console.error('Error while fetching host institutions:', err);
      },
    });
  }

  onSubmit() {
    this.submitError = null;
    if (this.applicationForm.valid) {
      this.appService.createApplication(this.applicationForm.value).subscribe({
        next: (response) => {
          // L'API ci restituisce l'id della nuova application creata,
          // usiamolo per reindirizzare alla pagina della nuova application
          this.router.navigate(['/applications', response.id]);
        },
        error: (err) => {
          this.submitError =
            err.error?.errormessage || 'Error while creating the application';
          console.error('Error while creating application:', err);
        },
      });
    } else {
      this.applicationForm.markAllAsTouched();
    }
  }
}

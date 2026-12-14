import { Component, inject, OnInit } from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ApplicationService } from '../../../applications/services/application.service';
import { AuthService } from '../../../../core/services/auth.service';
import { HostInstitution } from '../../../../shared/models/application.model';

// Pagina di gestione delle istituzioni partner.
// - Tutti gli utenti loggati possono vedere la lista.
// - Solo lo staff Overseas può creare ed eliminare istituzioni (API: POST/DELETE /api/institutions).
@Component({
  selector: 'app-institution-list',
  imports: [ReactiveFormsModule],
  templateUrl: './institution-list.component.html',
  styleUrl: './institution-list.component.css',
})
export class InstitutionListComponent implements OnInit {
  private appService = inject(ApplicationService);
  private authService = inject(AuthService);
  private fb = inject(FormBuilder);

  institutions: HostInstitution[] = [];
  currentUserRole: string | null = null;

  errorMessage: string | null = null;
  successMessage: string | null = null;

  // Form per la creazione di una nuova istituzione
  institutionForm: FormGroup;

  constructor() {
    this.institutionForm = this.fb.group({
      name: ['', Validators.required],
      country: ['', Validators.required],
      city: ['', Validators.required],
      website: [''], // opzionale
    });
  }

  ngOnInit() {
    // Recupero il ruolo dell'utente per decidere cosa mostrare
    this.authService.getProfile().subscribe({
      next: (res) => (this.currentUserRole = res.user.role),
      error: (err) => console.error('Error fetching profile:', err),
    });

    this.loadInstitutions();
  }

  // Carico la lista delle istituzioni dal backend
  loadInstitutions() {
    this.appService.getInstitutions().subscribe({
      next: (data) => (this.institutions = data),
      error: (err) => console.error('Error fetching institutions:', err),
    });
  }

  // Creo una nuova istituzione partner (staff Overseas)
  createInstitution() {
    this.errorMessage = null;
    this.successMessage = null;

    if (this.institutionForm.invalid) {
      this.errorMessage = 'Name, country and city are required';
      return;
    }

    this.appService.createInstitution(this.institutionForm.value).subscribe({
      next: (created) => {
        this.institutions.push(created); // aggiorno la lista senza ricaricare tutto
        this.institutionForm.reset();
        this.successMessage = 'Institution created successfully';
        setTimeout(() => (this.successMessage = null), 4000);
      },
      error: (err) => {
        this.errorMessage =
          err.error?.errormessage || 'Error while creating the institution';
        console.error('Error creating institution:', err);
      },
    });
  }

  // Elimino un'istituzione partner (staff Overseas)
  deleteInstitution(institution: HostInstitution) {
    this.errorMessage = null;
    this.successMessage = null;

    this.appService.deleteInstitution(institution._id).subscribe({
      next: () => {
        // rimuovo l'istituzione eliminata dalla lista locale
        this.institutions = this.institutions.filter(
          (i) => i._id !== institution._id,
        );
        this.successMessage = 'Institution deleted successfully';
        setTimeout(() => (this.successMessage = null), 4000);
      },
      error: (err) => {
        this.errorMessage =
          err.error?.errormessage || 'Error while deleting the institution';
        console.error('Error deleting institution:', err);
      },
    });
  }
}

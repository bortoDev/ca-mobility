import { Component, inject, OnInit } from '@angular/core';
import { ApplicationService } from '../../../applications/services/application.service';
import { AuthService } from '../../../../core/services/auth.service';
import { User } from '../../../../shared/models/user.model';
import { HostInstitution, MobilityApplication } from '../../../../shared/models/application.model';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-dashboard-main',
  imports: [RouterLink, FormsModule], // RouterLink per i link, FormsModule per il filtro
  templateUrl: './dashboard-main.component.html',
  styleUrl: './dashboard-main.component.css'
})
export class DashboardMainComponent implements OnInit {
  private authService = inject(AuthService);
  private appService = inject(ApplicationService);

  user: User | null = null;
  applications: MobilityApplication[] = [];

  // Filtro per stato
  statusFilter: string = 'all';

  // tutti gli stati possibili (per il menu a tendina del filtro)
  readonly allStatuses: string[] = [
    'created',
    'waiting_for_la_approval',
    'learning_agreement_approved',
    'pre_departure_completed',
    'mobility_in_progress',
    'under_exam_recognition',
    'exam_recognition_completed',
    'closed',
    'canceled',
  ];

  // lista filtrata mostrata nelle card
  get filteredApplications(): MobilityApplication[] {
    if (this.statusFilter === 'all') return this.applications;
    return this.applications.filter((a) => a.status === this.statusFilter);
  }

  // Statistiche
  // numero di pratiche per ogni stato presente (per i contatori in alto)
  get statusCounts(): { status: string; count: number }[] {
    const counts: { [s: string]: number } = {};
    for (const a of this.applications) counts[a.status] = (counts[a.status] || 0) + 1;
    return this.allStatuses
      .filter((s) => counts[s])
      .map((s) => ({ status: s, count: counts[s] }));
  }

  get totalCount(): number {
    return this.applications.length;
  }

  // Riepilogo per paese / istituzione (dashboard ufficio Overseas)
  // numero di pratiche per paese della sede ospitante
  get countryCounts(): { country: string; count: number }[] {
    const counts: { [c: string]: number } = {};
    for (const a of this.applications) {
      const host = a.hostInstitution;
      const country = host && typeof host === 'object' ? host.country : 'Unknown';
      counts[country] = (counts[country] || 0) + 1;
    }
    return Object.keys(counts)
      .sort()
      .map((c) => ({ country: c, count: counts[c] }));
  }

  // numero di pratiche per istituzione ospitante
  get institutionCounts(): { institution: string; count: number }[] {
    const counts: { [i: string]: number } = {};
    for (const a of this.applications) {
      const host = a.hostInstitution;
      const name = host && typeof host === 'object' ? host.name : 'Unknown';
      counts[name] = (counts[name] || 0) + 1;
    }
    return Object.keys(counts)
      .sort()
      .map((i) => ({ institution: i, count: counts[i] }));
  }

  // pratiche ancora "attive" (non chiuse né annullate)
  get activeCount(): number {
    return this.applications.filter(
      (a) => a.status !== 'closed' && a.status !== 'canceled',
    ).length;
  }

  // Notifiche / "azioni che ti aspettano" (in base al ruolo)
  // Derivate dalle pratiche già caricate: nessuna chiamata extra al server.
  get notifications(): string[] {
    const notes: string[] = [];
    const count = (predicate: (a: MobilityApplication) => boolean) =>
      this.applications.filter(predicate).length;

    if (this.user?.role === 'student') {
      const toUpload = count((a) => a.status === 'created');
      if (toUpload) notes.push(`${toUpload} application(s) to complete (add exams / upload the Learning Agreement)`);
      const toDate = count((a) => a.status === 'pre_departure_completed');
      if (toDate) notes.push(`${toDate} mobility(ies) started: enter your actual arrival/departure dates`);
      const toGrade = count((a) => a.status === 'mobility_in_progress' || a.status === 'under_exam_recognition');
      if (toGrade) notes.push(`${toGrade} application(s) where you can upload the Transcript and record exam grades`);
    } else if (this.user?.role === 'academic_coordinator') {
      const la = count((a) => a.status === 'waiting_for_la_approval');
      if (la) notes.push(`${la} Learning Agreement(s) waiting for your review`);
      const mods = count((a) => (a.laModifications || []).some((m) => m.status === 'pending'));
      if (mods) notes.push(`${mods} LA modification(s) proposed during mobility, waiting for your decision`);
      const rec = count((a) => a.status === 'under_exam_recognition');
      if (rec) notes.push(`${rec} application(s) with exams to recognise`);
    } else if (this.user?.role === 'overseas_staff') {
      const pre = count((a) => a.status === 'learning_agreement_approved');
      if (pre) notes.push(`${pre} application(s) ready for the pre-departure check`);
      const close = count((a) => a.status === 'exam_recognition_completed');
      if (close) notes.push(`${close} application(s) ready to be closed`);
    }
    return notes;
  }

  // ngOnInit è un metodo speciale che Angular chiama da solo non appena la pagina è pronta
  ngOnInit(){
    this.authService.getProfile().subscribe({
      next: (response) => {
        this.user = response.user;
        console.log("Logged in user:", this.user);
      },
      error: (err) => {
        console.error("Error while fetching profile:", err);
      }
    });

    this.appService.getApplications().subscribe({
      next: (data) => {
        this.applications = data;
        console.log("Applications available:", this.applications);
      },
      error: (err) => {
        console.error("Error while fetching applications:", err);
      }

    });
  }

  // Questi metodi aiutano a mostrare i nomi degli studenti e delle sedi anche se i dati non sono completamente popolati
  getStudentName(student: User | string | undefined): string {
    if (!student) return 'Studente non assegnato';

    // Se è una stringa (ID non popolato dal DB)
    if (typeof student === 'string') {
      return `Studente (ID: ${student})`;
    }

    // Se è l'oggetto popolato
    return `${student.name} ${student.surname}`;
  }

  getHostName(host: HostInstitution | string | undefined): string {
    if (!host) return 'Destinazione non assegnata';

    // Se è una stringa (ID non popolato dal DB)
    if (typeof host === 'string') {
      return `Sede (ID: ${host})`;
    }

    // Se è l'oggetto popolato
    return host.name;
  }

}

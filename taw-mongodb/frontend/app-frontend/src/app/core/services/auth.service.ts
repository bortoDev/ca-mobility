import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { BehaviorSubject, tap } from 'rxjs';
import { User } from '../../shared/models/user.model'; // Importo il modello User per poterlo usare nella getProfile

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient); // Inietto HttpClient per poter fare richieste al server
  private apiUrl = 'http://localhost:8080/api'; // URL del backend

  // Stato reattivo dell'utente loggato: i componenti (es. la navbar) si iscrivono a
  // currentUser$ e si aggiornano automaticamente al login/logout, senza dover ricaricare la pagina.
  private currentUserSubject = new BehaviorSubject<User | null>(null);
  public currentUser$ = this.currentUserSubject.asObservable();

  login(mail: string, pass: string){
    // Codifico le credenziali in base64 come richiede il backend
    const base64Credentials = btoa(`${mail}:${pass}`);

    // Creo l'intestazione della chiamata http
    const headers = new HttpHeaders({
      'Authorization': `Basic ${base64Credentials}`
    });

    // Faccio la chiamata POST. Essendo Basic Auth, il body è {} e le credenziali sono nell'header
    return this.http.post<any>(`${this.apiUrl}/login`, {}, { headers }).pipe(

      // tap permette di eseguire un'azione con la risposta senza modificarla
      tap(response => {
        if(response.token){
          // Salviamo il token nel LocalStorage per poterlo usare nelle chiamate future
          localStorage.setItem('jwt_token', response.token);

          // Carico subito il profilo così la navbar (e chiunque ascolti currentUser$) si aggiorna
          this.loadCurrentUser();
        }
      })
    );
  }

  // Per capire se sono gia loggato
  getToken(){
    return localStorage.getItem('jwt_token');
  }

  // Metodo per ottenere le info dell'utente loggato
  getProfile(){
    return this.http.get<{ error: boolean, errormessage: string, user: User }>(
      `${this.apiUrl}/users/me`
    );
  }

  // Recupera il profilo dal backend e aggiorna lo stato reattivo.
  // Usato dopo il login e al caricamento dell'app quando esiste già un token (es. refresh pagina).
  loadCurrentUser(){
    if(!this.getToken()){
      this.currentUserSubject.next(null);
      return;
    }
    this.getProfile().subscribe({
      next: (res) => this.currentUserSubject.next(res.user),
      error: () => this.currentUserSubject.next(null)
    });
  }

  // Metodo per il logout
  logout(){
    // Rimuovo il token dal LocalStorage
    localStorage.removeItem('jwt_token');

    // Azzero lo stato reattivo così la navbar si svuota immediatamente
    this.currentUserSubject.next(null);
  }
}

import { Component, inject, OnInit } from '@angular/core';

// Router serve per navigare tra le pagine dell'applicazione, 
// RouterLink è una direttiva che permette di creare link di navigazione
import { Router, RouterLink } from '@angular/router'; 

import { AuthService } from '../../services/auth.service';
import { User } from '../../../shared/models/user.model';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.css'
})
export class NavbarComponent implements OnInit {
  private authService = inject(AuthService);
  private router = inject(Router);

  user: User | null = null;

  ngOnInit(){
    // Mi iscrivo allo stato reattivo: la navbar si aggiorna da sola a ogni login/logout
    // senza bisogno di ricaricare la pagina.
    this.authService.currentUser$.subscribe((user) => (this.user = user));

    // Se esiste già un token (es. l'utente ricarica la pagina o ci arriva direttamente loggato),
    // carico il profilo così lo stato reattivo viene popolato.
    if(this.authService.getToken()){
      this.authService.loadCurrentUser();
    }
  }

  logout(){
    this.authService.logout(); // svuota anche lo stato reattivo -> la navbar si aggiorna da sola
    // Spedisco l'utente alla pagina di login dopo il logout
    this.router.navigate(['/login']);
  }
}

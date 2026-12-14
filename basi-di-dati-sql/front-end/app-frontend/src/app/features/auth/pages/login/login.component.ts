import { Component, inject } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../../../core/services/auth.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css'
})
export class LoginComponent {
  loginForm: FormGroup;
  loginError: string | null = null; // messaggio di errore mostrato in caso di credenziali errate
  private fb = inject(FormBuilder); // FormBuilder è uno strumento fornito da Angular per creare facilmente form reattivi

  private authService = inject(AuthService); // Iniettiamo il servizio di autenticazione per poterlo usare nel componente

  private router = inject(Router); // Iniettiamo il Router per poter navigare tra le pagine

  constructor(){
    this.loginForm = this.fb.group({
      mail: ['', Validators.required], // '' è il valore iniziale, Validators.required è per dire che è obbligatorio
      password: ['', Validators.required]
    })
  }

  onSubmit(){ // metodo chiamato quendo si preme il pulsante invia
    this.loginError = null; // pulisco eventuali errori precedenti

    if(this.loginForm.valid){
      this.authService.login(this.loginForm.value.mail, this.loginForm.value.password).subscribe({
        next: (response) => {
          console.log("Login successful", response);
          this.router.navigate(['/dashboard']) // Reindirizza l'utente alla dashboard
        },
        error: (err) => {
          console.error("Login failed", err);
          // Mostro un messaggio chiaro all'utente invece di fallire in silenzio
          this.loginError =
            err.status === 401
              ? 'Invalid email or password'
              : (err.error?.errormessage || 'Login failed, please try again');
        }
      });
    }
    else{
      this.loginForm.markAllAsTouched(); // Questo serve per far apparire i messaggi di errore di validazione

      console.log("Form not valid");
    }
  }
}

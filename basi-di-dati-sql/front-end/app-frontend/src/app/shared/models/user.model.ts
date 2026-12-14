// la keyword export serve per rendere disponibile questa interfaccia in altri file

// Definiamo i ruoli possibili
// La variabile Role potrà avere come valore solo una di queste tre stringhe
export type Role = "student" | "academic_coordinator" | "overseas_staff";

// Definiamo la struttura dell'utente
export interface User{
    _id: string;
    name: string;
    surname: string;
    mail: string;
    role: Role; // questo è il tipo appena creato

    // il ? significe che il campo è opzionale
    // se l'utente è un professore, studentID non esisterà e non ci sarà errore
    studentID?: string;
    degreeProgram?: string;
    department?: string;
}
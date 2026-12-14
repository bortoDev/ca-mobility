import mongoose = require('mongoose');
import crypto = require('crypto');


/*  Modello Mongoose per gli utenti (User).
    Campi:
     - name: string
     - surname: string
     - mail: string (univoca)
     - role: "student" | "academic_coordinator" | "overseas_staff"
     - salt: string (sale per l'hashing della password)
     - digest: string (password hashata)

     Se il ruolo è "student" sono richiesti anche:
     - studentID: string (univoco)
     - degreeProgram: string

     Se il ruolo è "academic_coordinator" è richiesto anche:
     - department: string
*/

// interfaccia TypeScript del documento User
export interface User extends mongoose.Document {
    name: string,
    surname: string,
    mail: string,
    role: "student" | "academic_coordinator" | "overseas_staff",
    salt: string,    // sale casuale mischiato alla password prima dell'hashing
    digest: string,  // hash della password (digest)

    // solo per gli studenti
    studentID?: string,
    degreeProgram?: string,

    // solo per i docenti referenti
    department?: string,

    // metodi
    setPassword: (pwd:string) => void,  // imposta la password (hashata con un sale casuale)
    validatePassword: (pwd:string) => boolean, // verifica una password confrontando l'hash
    getRole: () => String, // restituisce il ruolo dell'utente

}

// schema Mongoose del documento User
const userSchema = new mongoose.Schema<User>( {
    name: {
        type: mongoose.SchemaTypes.String,
        required: true
    },
    surname: {
        type: mongoose.SchemaTypes.String,
        required: true
    },
    mail: {
        type: mongoose.SchemaTypes.String,
        required: true,
        unique: true
    },
    role:  {
        type: mongoose.SchemaTypes.String,
        required: true,
        enum: ["student", "academic_coordinator", "overseas_staff"]
    },
    salt:  {
        type: mongoose.SchemaTypes.String,
        required: false
    },
    digest:  {
        type: mongoose.SchemaTypes.String,
        required: false
    },

     // solo per gli studenti
    studentID: {
        type: mongoose.SchemaTypes.String,
        required: function(this: User) { return this.role === "student"; },
        unique: true,
        sparse: true
    },
    degreeProgram: {
        type: mongoose.SchemaTypes.String,
        required: function(this: User) { return this.role === "student"; },
        sparse: true,

    },

    // solo per i docenti referenti
    department: {
        type: mongoose.SchemaTypes.String,
        required: function(this: User) { return this.role === "academic_coordinator"; },
        sparse: true,
    }

} );

// genera un sale casuale, hasha la password con quel sale e salva sale e digest
userSchema.methods.setPassword = function( pwd:string ) {
    this.salt = crypto.randomBytes(16).toString('hex'); // sale: stringa esadecimale casuale di 16 byte
    const hmac = crypto.createHmac('sha512', this.salt );
    hmac.update( pwd );
    this.digest = hmac.digest('hex'); // il digest dipende sia dalla password sia dal sale
}


userSchema.methods.validatePassword = function( pwd:string ):boolean {
    // ricalcoliamo il digest con lo stesso HMAC e controlliamo che coincida
    // con quello salvato nel database
    const hmac = crypto.createHmac('sha512', this.salt );
    hmac.update(pwd);
    const digest = hmac.digest('hex');
    return (this.digest === digest);

}

// restituisce il ruolo dell'utente
userSchema.methods.getRole = function(): String {
    return this.role;
}



// pattern singleton per il model degli utenti
let userModel:mongoose.Model<User>|undefined;

// restituisce lo schema Mongoose
export function getSchema() { return userSchema; }

// restituisce il Model Mongoose per User
export function getModel() : mongoose.Model< User >  {
    if( !userModel ) {
        userModel = mongoose.model('User', getSchema() )
    }
    return userModel;
}

// crea un nuovo documento User (non ancora salvato)
export function newUser( data:{name:string;surname:string;mail:string;role:string} ): User {
    let _usermodel = getModel();
    let user = new _usermodel( data );
    return user;
}

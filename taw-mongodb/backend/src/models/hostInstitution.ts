import mongoose = require('mongoose');

/*
    Modello Mongoose per le sedi ospitanti (HostInstitution).
    Campi:
     - name: string (univoco)
     - country: string
     - city: string
     - website: string (opzionale)
    E' la lista predefinita di sedi tra cui lo studente sceglie per la sua pratica.
*/

// interfaccia TypeScript del documento HostInstitution
export interface HostInstitution extends mongoose.Document {
    name: string,
    country: string,
    city: string,
    website?: string,
}

// schema Mongoose del documento HostInstitution
const hostInstitutionSchema = new mongoose.Schema<HostInstitution>( {
    name: {
        type: mongoose.SchemaTypes.String,
        required: true,
        unique: true
    },
    country: {
        type: mongoose.SchemaTypes.String,
        required: true
    },
    city: {
        type: mongoose.SchemaTypes.String,
        required: true
    },
    website: {
        type: mongoose.SchemaTypes.String,
        required: false
    }
} );

export function getSchema() { return hostInstitutionSchema; }

// usiamo il pattern singleton per il model
let hostInstitutionModel:mongoose.Model<HostInstitution>|undefined;


// restituisce il Model Mongoose per HostInstitution
export function getModel() : mongoose.Model< HostInstitution >  {
    if( !hostInstitutionModel ) {
        hostInstitutionModel = mongoose.model('HostInstitution', getSchema() )
    }
    return hostInstitutionModel;
}


// crea un nuovo documento HostInstitution (non ancora salvato)
export function newHostInstitution( data:{name:string;country:string;city:string;website?:string} ): HostInstitution {
    let _hostInstitution = getModel()
    let hostInstitution = new _hostInstitution(data);
    return hostInstitution;
}



import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// Firebase is used ONLY for Google Sign-In authentication.
// All application data is stored in Neon PostgreSQL.
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

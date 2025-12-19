// services/firebase.ts
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

// Tu configuración exacta de FretFlow
const firebaseConfig = {
  apiKey: "AIzaSyCCqiFaCNrsFVvRETsCetqDln9G0QQ1hpA",
  authDomain: "fretflow-bandolallanera-fb2ea.firebaseapp.com",
  projectId: "fretflow-bandolallanera-fb2ea",
  storageBucket: "fretflow-bandolallanera-fb2ea.firebasestorage.app",
  messagingSenderId: "837647836362",
  appId: "1:837647836362:web:f9bb3e7f1eed84f72d8033",
  measurementId: "G-E0K91JN6D8"
};

// 1. Inicializar la App
const app = initializeApp(firebaseConfig);

// 2. Exportar la Autenticación y la Base de Datos para usarlas en toda la app
export const auth = getAuth(app);
export const db = getFirestore(app);

export default app;
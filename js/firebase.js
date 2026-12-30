/* Firebase: mesma configuração e coleções do app original. Schema intacto. */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, onSnapshot }
  from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

/* Configuração reutilizada exatamente do app atual. */
const firebaseConfig = {
      apiKey: "AIzaSyA3TTrBSk-s3fRMIXZsys0B8G5tg9u0ekE",
      authDomain: "controle-glicemia-6b4c4.firebaseapp.com",
      projectId: "controle-glicemia-6b4c4",
      storageBucket: "controle-glicemia-6b4c4.firebasestorage.app",
      messagingSenderId: "1025783024932",
      appId: "1:1025783024932:web:524c7d975877e7521577b1"
    };

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);
const glycemiaCol = collection(db, "glycemia_records");
const growthCol = collection(db, "anthropometrics_records");
const a1cCol = collection(db, "hba1c_records");

export { db, glycemiaCol, growthCol, a1cCol, addDoc, updateDoc, deleteDoc, doc, onSnapshot };

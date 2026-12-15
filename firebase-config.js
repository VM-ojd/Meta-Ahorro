import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAM2IRSyeNezH-eSaKKgyVN3sqb-mfZDbc",
  authDomain: "meta-ahorro-aa4ef.firebaseapp.com",
  databaseURL: "https://meta-ahorro-aa4ef-default-rtdb.firebaseio.com",
  projectId: "meta-ahorro-aa4ef",
  storageBucket: "meta-ahorro-aa4ef.firebasestorage.app",
  messagingSenderId: "260677121875",
  appId: "1:260677121875:web:b455b69b9ad98f235f53a6"
};

export const BOT_TOKEN = "9048948745:AAGlEEeb_GKbu3Gi02jpDCknvFf6_gRlRTw";
export const GOAL_AMOUNT = 8000;
export const START_DATE = new Date("2026-12-15T00:00:00");
export const TARGET_DATE = new Date("2030-01-01T00:00:00");

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);

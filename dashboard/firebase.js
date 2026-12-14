// Firebase web SDK setup. The web config is public by design; access is
// enforced by Firestore security rules (see /firestore.rules).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  updateProfile, signOut, sendPasswordResetEmail,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, doc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyCqV34R8GvdHnblE_iug6NrLRXba-E0sHg',
  authDomain: 'snowfarm-logn.firebaseapp.com',
  projectId: 'snowfarm-logn',
  storageBucket: 'snowfarm-logn.firebasestorage.app',
  messagingSenderId: '1048747110696',
  appId: '1:1048747110696:web:bd977fe236a2753ab3e01d',
});

export const auth = getAuth(app);
export const db = getFirestore(app);

export const watchUser = (cb) => onAuthStateChanged(auth, cb);

export async function signIn(email, password) {
  return signInWithEmailAndPassword(auth, email, password);
}

export async function signUp(name, email, password) {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(user, { displayName: name });
  await setDoc(doc(db, 'users', user.uid), { name, email, createdAt: serverTimestamp() });
  return user;
}

export const resetPassword = (email) => sendPasswordResetEmail(auth, email);
export const logOut = () => signOut(auth);

const MESSAGES = {
  'auth/invalid-email': 'That email address doesn’t look right.',
  'auth/missing-password': 'Enter your password.',
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'No account with that email. Create one instead?',
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/weak-password': 'Use at least 6 characters for the password.',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
};
export const authMessage = (e) => MESSAGES[e?.code] || 'Something went wrong. Please try again.';

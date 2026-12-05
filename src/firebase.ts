import { Analytics, getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import { FirebaseError, initializeApp } from 'firebase/app';

const firebaseConfig = {
  apiKey: "AIzaSyDVHtSeECFLsb-t_9Mr56NaG5t_BWOz0d4",
  authDomain: "expense-tracker-10d4a.firebaseapp.com",
  projectId: "expense-tracker-10d4a",
  storageBucket: "expense-tracker-10d4a.firebasestorage.app",
  messagingSenderId: "826821523621",
  appId: "1:826821523621:web:90bc30b7da88346fc5f54c",
  measurementId: "G-RP28SW0VRJ",
};

export function isFirebaseAuthSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  return proto === 'http:' || proto === 'https:';
}

export const firebaseApp = initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);

if (isFirebaseAuthSupported()) {
  setPersistence(firebaseAuth, browserLocalPersistence).catch(() => {
    // Fallback to default persistence in restricted browser contexts
  });
}

export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

let analyticsInstance: Analytics | null = null;
if (isFirebaseAuthSupported()) {
  isAnalyticsSupported()
    .then((supported) => {
      if (supported) {
        analyticsInstance = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {
      // Ignore analytics initialization failures in ad-blocked/offline environments
    });
}

export function getFirebaseAnalytics(): Analytics | null {
  return analyticsInstance;
}

export function mapFirebaseAuthError(error: unknown): Error {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return new Error('Invalid email or password.');
      case 'auth/email-already-in-use':
        return new Error('An account with this email already exists.');
      case 'auth/weak-password':
        return new Error('Password must be at least 6 characters.');
      case 'auth/invalid-email':
        return new Error('Please enter a valid email address.');
      case 'auth/too-many-requests':
        return new Error('Too many authentication attempts. Please wait a moment and try again.');
      case 'auth/popup-closed-by-user':
        return new Error('Google sign-in popup was closed before completing sign in.');
      case 'auth/popup-blocked':
        return new Error('Sign-in popup was blocked by your browser. Please allow popups and try again.');
      case 'auth/operation-not-allowed':
        return new Error(
          'This sign-in provider is not enabled in Firebase Console (Authentication -> Sign-in method).'
        );
      case 'auth/unauthorized-domain':
        return new Error(
          'This domain is not authorized in Firebase Console (Authentication -> Settings -> Authorized domains).'
        );
      case 'auth/requires-recent-login':
        return new Error('For security, please sign out and sign back in before deleting your account.');
      case 'auth/network-request-failed':
        return new Error('Network error while contacting Firebase Authentication.');
      default:
        return new Error(error.message || 'Authentication failed.');
    }
  }
  return error instanceof Error ? error : new Error('Authentication failed.');
}

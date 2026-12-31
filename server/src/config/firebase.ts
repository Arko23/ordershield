import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getEnv } from "./env";

let cachedApp: App | null = null;
let cachedAuth: Auth | null = null;

function initFirebaseAdminApp(): App {
  if (cachedApp) {
    return cachedApp;
  }

  const existingApps = getApps();
  if (existingApps.length > 0) {
    cachedApp = existingApps[0];
    return cachedApp;
  }

  const env = getEnv();

  const hasInlineCredentials =
    Boolean(env.FIREBASE_PROJECT_ID) &&
    Boolean(env.FIREBASE_CLIENT_EMAIL) &&
    Boolean(env.FIREBASE_PRIVATE_KEY);

  if (hasInlineCredentials) {
    cachedApp = initializeApp({
      credential: cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY,
      }),
    });
    console.log("[firebase] initialized Firebase Admin SDK with env credentials");
    return cachedApp;
  }

  if (env.GOOGLE_APPLICATION_CREDENTIALS) {
    cachedApp = initializeApp({
      credential: applicationDefault(),
      ...(env.FIREBASE_PROJECT_ID ? { projectId: env.FIREBASE_PROJECT_ID } : {}),
    });
    console.log(
      "[firebase] initialized Firebase Admin SDK with applicationDefault credentials"
    );
    return cachedApp;
  }

  throw new Error(
    "Firebase Admin SDK is not configured. Provide either FIREBASE_PROJECT_ID + FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY or GOOGLE_APPLICATION_CREDENTIALS."
  );
}

/**
 * Returns the singleton Firebase Admin Auth instance.
 * Supports either inline env credentials or GOOGLE_APPLICATION_CREDENTIALS.
 */
export function getFirebaseAdminAuth(): Auth {
  if (cachedAuth) {
    return cachedAuth;
  }

  const app = initFirebaseAdminApp();
  cachedAuth = getAuth(app);
  return cachedAuth;
}

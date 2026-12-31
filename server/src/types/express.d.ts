import type { UserRole } from "../models/User";

export interface FirebaseRequestUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

export interface AuthenticatedUser {
  userId: string;
  firebaseUid: string;
  email: string;
  displayName: string;
  role: UserRole;
  shopId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      firebaseUser?: FirebaseRequestUser;
      auth?: AuthenticatedUser;
    }
  }
}

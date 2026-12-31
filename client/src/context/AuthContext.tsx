"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";

import { ApiError, syncSession } from "@/lib/api";
import {
  getFirebaseAuth,
  getGoogleAuthProvider,
  isFirebaseConfigured,
} from "@/lib/firebase";
import type { AuthSessionDTO, ShopDTO, UserDTO } from "@/types/auth";

export interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: UserDTO | null;
  shop: ShopDTO | null;
  loading: boolean;
  syncError: string | null;
  syncErrorCode: string | null;
  firebaseReady: boolean;
  signInWithEmail: (
    email: string,
    password: string
  ) => Promise<AuthSessionDTO | null>;
  signUpWithEmail: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<AuthSessionDTO | null>;
  signInWithGoogle: () => Promise<AuthSessionDTO | null>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<AuthSessionDTO | null>;
  resendVerificationEmail: () => Promise<void>;
  setSession: (session: AuthSessionDTO) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function mapAuthError(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Invalid email or password. Double-check your credentials and try again.";
      case "auth/email-already-in-use":
        return "An account already exists with this email. Sign in instead.";
      case "auth/weak-password":
        return "Password is too weak. Use at least 6 characters.";
      case "auth/invalid-email":
        return "Enter a valid email address.";
      case "auth/popup-closed-by-user":
        return "Google sign-in popup was closed before finishing authentication.";
      case "auth/cancelled-popup-request":
        return "Another authentication popup is already active. Please try again.";
      case "auth/unauthorized-domain":
        return "This domain is not authorized for Firebase Auth. Add it in Firebase Console.";
      case "auth/too-many-requests":
        return "Too many attempts detected. Wait a moment before trying again.";
      case "auth/network-request-failed":
        return "Network error while contacting Firebase Auth. Check your connection.";
      default:
        return error.message || "Authentication failed. Please try again.";
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "An unexpected authentication error occurred.";
}

interface AuthProviderProps {
  children: ReactNode;
}

interface SyncResult {
  session: AuthSessionDTO | null;
  requestId: number;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const firebaseReady = isFirebaseConfigured();

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<UserDTO | null>(null);
  const [shop, setShop] = useState<ShopDTO | null>(null);
  const [loading, setLoading] = useState<boolean>(firebaseReady);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncErrorCode, setSyncErrorCode] = useState<string | null>(null);

  const syncRequestIdRef = useRef<number>(0);
  const activeUserUidRef = useRef<string | null>(null);
  const interactiveAuthInFlightRef = useRef<boolean>(false);

  const applySession = useCallback((session: AuthSessionDTO) => {
    setUser(session.user);
    setShop(session.shop);
    setSyncError(null);
    setSyncErrorCode(null);
  }, []);

  const performSessionSync = useCallback(
    async (
      fbUser: FirebaseUser,
      options?: { displayName?: string; forceRefreshToken?: boolean }
    ): Promise<SyncResult> => {
      const requestId = ++syncRequestIdRef.current;
      const effectiveDisplayName =
        options?.displayName ?? fbUser.displayName ?? undefined;

      try {
        const session = await syncSession(effectiveDisplayName, {
          forceRefreshToken: options?.forceRefreshToken,
        });
        if (syncRequestIdRef.current !== requestId) {
          return { session: null, requestId };
        }
        activeUserUidRef.current = fbUser.uid;
        applySession(session);
        return { session, requestId };
      } catch (err) {
        if (syncRequestIdRef.current !== requestId) {
          return { session: null, requestId };
        }
        const errorCode = err instanceof ApiError ? err.code : null;
        if (activeUserUidRef.current !== fbUser.uid) {
          setUser(null);
          setShop(null);
        }
        setSyncError(mapAuthError(err));
        setSyncErrorCode(errorCode);
        return { session: null, requestId };
      }
    },
    [applySession]
  );

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      return;
    }

    let cancelled = false;

    const unsubscribe = onIdTokenChanged(auth, async (nextFbUser) => {
      if (cancelled || interactiveAuthInFlightRef.current) {
        return;
      }

      if (!nextFbUser) {
        syncRequestIdRef.current += 1;
        activeUserUidRef.current = null;
        setFirebaseUser(null);
        setUser(null);
        setShop(null);
        setSyncError(null);
        setSyncErrorCode(null);
        setLoading(false);
        return;
      }

      setFirebaseUser(nextFbUser);
      const isNewIdentity = activeUserUidRef.current !== nextFbUser.uid;
      if (isNewIdentity) {
        setLoading(true);
      }

      const { requestId } = await performSessionSync(nextFbUser);
      if (!cancelled && requestId === syncRequestIdRef.current) {
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      syncRequestIdRef.current += 1;
      unsubscribe();
    };
  }, [performSessionSync]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthSessionDTO | null> => {
      const auth = getFirebaseAuth();
      if (!auth) {
        throw new Error(
          "Firebase Auth is not configured. Populate NEXT_PUBLIC_FIREBASE_* in client/.env.local."
        );
      }

      setSyncError(null);
      setSyncErrorCode(null);
      interactiveAuthInFlightRef.current = true;
      try {
        const credential = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        setFirebaseUser(credential.user);
        const { session } = await performSessionSync(credential.user);
        setLoading(false);
        return session;
      } catch (error) {
        throw new Error(mapAuthError(error));
      } finally {
        interactiveAuthInFlightRef.current = false;
      }
    },
    [performSessionSync]
  );

  const signUpWithEmail = useCallback(
    async (
      displayName: string,
      email: string,
      password: string
    ): Promise<AuthSessionDTO | null> => {
      const auth = getFirebaseAuth();
      if (!auth) {
        throw new Error(
          "Firebase Auth is not configured. Populate NEXT_PUBLIC_FIREBASE_* in client/.env.local."
        );
      }

      const trimmedName = displayName.trim();
      setSyncError(null);
      setSyncErrorCode(null);
      interactiveAuthInFlightRef.current = true;

      try {
        const credential = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );

        if (trimmedName) {
          await updateProfile(credential.user, { displayName: trimmedName });
        }

        await sendEmailVerification(credential.user).catch(() => undefined);
        await credential.user.getIdToken(true);

        setFirebaseUser(credential.user);
        const { session } = await performSessionSync(credential.user, {
          displayName: trimmedName || undefined,
        });
        setLoading(false);
        return session;
      } catch (error) {
        throw new Error(mapAuthError(error));
      } finally {
        interactiveAuthInFlightRef.current = false;
      }
    },
    [performSessionSync]
  );

  const signInWithGoogle = useCallback(async (): Promise<AuthSessionDTO | null> => {
    const auth = getFirebaseAuth();
    if (!auth) {
      throw new Error(
        "Firebase Auth is not configured. Populate NEXT_PUBLIC_FIREBASE_* in client/.env.local."
      );
    }

    setSyncError(null);
    setSyncErrorCode(null);
    interactiveAuthInFlightRef.current = true;

    try {
      const credential = await signInWithPopup(auth, getGoogleAuthProvider());
      setFirebaseUser(credential.user);
      const { session } = await performSessionSync(credential.user, {
        displayName: credential.user.displayName ?? undefined,
      });
      setLoading(false);
      return session;
    } catch (error) {
      throw new Error(mapAuthError(error));
    } finally {
      interactiveAuthInFlightRef.current = false;
    }
  }, [performSessionSync]);

  const signOut = useCallback(async (): Promise<void> => {
    const auth = getFirebaseAuth();
    syncRequestIdRef.current += 1;
    activeUserUidRef.current = null;
    interactiveAuthInFlightRef.current = false;

    if (auth) {
      await firebaseSignOut(auth);
    }

    setFirebaseUser(null);
    setUser(null);
    setShop(null);
    setSyncError(null);
    setSyncErrorCode(null);
    setLoading(false);
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthSessionDTO | null> => {
    const auth = getFirebaseAuth();
    const current = auth?.currentUser ?? firebaseUser;
    if (!current) {
      return null;
    }

    setSyncError(null);
    setSyncErrorCode(null);

    try {
      await current.reload().catch(() => undefined);
      await current.getIdToken(true);
    } catch (error) {
      setSyncError(mapAuthError(error));
      return null;
    }

    const { session } = await performSessionSync(current, {
      forceRefreshToken: true,
    });
    return session;
  }, [firebaseUser, performSessionSync]);

  const resendVerificationEmail = useCallback(async (): Promise<void> => {
    const auth = getFirebaseAuth();
    const current = auth?.currentUser ?? firebaseUser;
    if (!current) {
      throw new Error("No active session found. Please sign in again.");
    }

    try {
      await sendEmailVerification(current);
    } catch (error) {
      throw new Error(mapAuthError(error));
    }
  }, [firebaseUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      user,
      shop,
      loading,
      syncError,
      syncErrorCode,
      firebaseReady,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOut,
      refreshSession,
      resendVerificationEmail,
      setSession: applySession,
    }),
    [
      firebaseUser,
      user,
      shop,
      loading,
      syncError,
      syncErrorCode,
      firebaseReady,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOut,
      refreshSession,
      resendVerificationEmail,
      applySession,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider>.");
  }
  return ctx;
}

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  type User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase.ts';
import type { AdminRecord, ProviderProfile, UserMode, UserPrivate, UserPublic } from '../types/marketplace.ts';

export const SUPER_ADMIN_EMAIL = 'khalilkhalid7620@gmail.com';

interface AuthContextValue {
  user: User | null;
  userPublic: UserPublic | null;
  userPrivate: UserPrivate | null;
  providerProfile: ProviderProfile | null;
  adminRecord: AdminRecord | null;
  isAdmin: boolean;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  switchMode: (mode: UserMode) => Promise<void>;
  updatePrivateLocation: (patch: {
    phone?: string;
    savedAreaName?: string;
    savedAddress?: string;
    lat?: number;
    lng?: number;
  }) => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userPublic, setUserPublic] = useState<UserPublic | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [providerProfile, setProviderProfile] = useState<ProviderProfile | null>(null);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  const ensureUserDocs = useCallback(async (firebaseUser: User) => {
    const publicRef = doc(db, 'users', firebaseUser.uid);
    const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');

    try {
      const pubSnap = await getDoc(publicRef);
      if (!pubSnap.exists()) {
        const initialPublic: Record<string, unknown> = {
          uid: firebaseUser.uid,
          displayName: (firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'CanYou Member').slice(0, 80),
          activeMode: 'customer',
          isProvider: false,
          isVerifiedProvider: false,
          status: 'ACTIVE',
          ratingAvg: 0,
          reviewCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (firebaseUser.photoURL && firebaseUser.photoURL.length <= 500) {
          initialPublic.photoURL = firebaseUser.photoURL;
        }
        await setDoc(publicRef, initialPublic);
      }

      const privSnap = await getDoc(privateRef);
      if (!privSnap.exists()) {
        await setDoc(privateRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email || `${firebaseUser.uid}@canyou.local`,
          savedAreaName: 'Wuse II, Abuja',
          lat: 9.0765,
          lng: 7.4756,
          updatedAt: serverTimestamp(),
        });
      }

      // Bootstrap owner Super Admin record if email matches and is verified
      if (
        firebaseUser.emailVerified &&
        firebaseUser.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
      ) {
        const adminRef = doc(db, 'admins', firebaseUser.uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            role: 'super_admin',
            isActive: true,
            createdAt: serverTimestamp(),
          });
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${firebaseUser.uid}`);
    }
  }, []);

  useEffect(() => {
    let unsubPublic: (() => void) | undefined;
    let unsubPrivate: (() => void) | undefined;
    let unsubProvider: (() => void) | undefined;
    let unsubAdmin: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      unsubPublic?.();
      unsubPrivate?.();
      unsubProvider?.();
      unsubAdmin?.();

      setUser(firebaseUser);
      setAuthError(null);

      if (!firebaseUser) {
        setUserPublic(null);
        setUserPrivate(null);
        setProviderProfile(null);
        setAdminRecord(null);
        setLoading(false);
        return;
      }

      try {
        await ensureUserDocs(firebaseUser);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to load profile');
      }

      unsubPublic = onSnapshot(
        doc(db, 'users', firebaseUser.uid),
        (snap) => {
          setUserPublic(snap.exists() ? (snap.data() as UserPublic) : null);
          setLoading(false);
        },
        (err) => {
          console.error('User public listener error:', err);
          setLoading(false);
        }
      );

      unsubPrivate = onSnapshot(
        doc(db, 'users', firebaseUser.uid, 'private', 'info'),
        (snap) => {
          setUserPrivate(snap.exists() ? (snap.data() as UserPrivate) : null);
        },
        (err) => console.error('User private listener error:', err)
      );

      unsubProvider = onSnapshot(
        doc(db, 'providers', firebaseUser.uid),
        (snap) => {
          setProviderProfile(snap.exists() ? (snap.data() as ProviderProfile) : null);
        },
        () => {
          // Provider doc may not exist until onboarding; ignore non-fatal read error
          setProviderProfile(null);
        }
      );

      unsubAdmin = onSnapshot(
        doc(db, 'admins', firebaseUser.uid),
        (snap) => {
          setAdminRecord(snap.exists() ? (snap.data() as AdminRecord) : null);
        },
        () => {
          setAdminRecord(null);
        }
      );
    });

    return () => {
      unsubAuth();
      unsubPublic?.();
      unsubPrivate?.();
      unsubProvider?.();
      unsubAdmin?.();
    };
  }, [ensureUserDocs]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in was cancelled or failed.';
      setAuthError(msg);
      throw error;
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
  }, []);

  const switchMode = useCallback(
    async (mode: UserMode) => {
      if (!user) return;
      const ref = doc(db, 'users', user.uid);
      try {
        await updateDoc(ref, {
          activeMode: mode,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user]
  );

  const updateDisplayName = useCallback(
    async (displayName: string) => {
      if (!user) return;
      const trimmed = displayName.trim().slice(0, 80);
      if (!trimmed) return;
      const ref = doc(db, 'users', user.uid);
      try {
        await updateDoc(ref, {
          displayName: trimmed,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user]
  );

  const updatePrivateLocation = useCallback(
    async (patch: {
      phone?: string;
      savedAreaName?: string;
      savedAddress?: string;
      lat?: number;
      lng?: number;
    }) => {
      if (!user) return;
      const ref = doc(db, 'users', user.uid, 'private', 'info');
      const cleaned: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (patch.phone !== undefined && patch.phone.trim()) cleaned.phone = patch.phone.trim().slice(0, 32);
      if (patch.savedAreaName !== undefined && patch.savedAreaName.trim()) {
        cleaned.savedAreaName = patch.savedAreaName.trim().slice(0, 140);
      }
      if (patch.savedAddress !== undefined && patch.savedAddress.trim()) {
        cleaned.savedAddress = patch.savedAddress.trim().slice(0, 240);
      }
      if (typeof patch.lat === 'number' && Number.isFinite(patch.lat)) cleaned.lat = patch.lat;
      if (typeof patch.lng === 'number' && Number.isFinite(patch.lng)) cleaned.lng = patch.lng;

      try {
        await updateDoc(ref, cleaned);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/private/info`);
      }
    },
    [user]
  );

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const isAdmin = Boolean(
    user?.emailVerified &&
      (user.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase() ||
        (adminRecord && adminRecord.isActive))
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        userPublic,
        userPrivate,
        providerProfile,
        adminRecord,
        isAdmin,
        loading,
        authError,
        signInWithGoogle,
        signOut,
        switchMode,
        updatePrivateLocation,
        updateDisplayName,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

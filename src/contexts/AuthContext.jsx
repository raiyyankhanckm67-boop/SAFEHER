import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { subscribeAuthState, signOutUser } from '../services/authService';
import { checkIsAdminUser } from '../services/adminService';
import { ensureUserProfile, updateUserProfile } from '../services/db';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [authUser, setAuthUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAuthState(async (user) => {
      if (!active) return;

      if (user) {
        const adminFlag = await checkIsAdminUser(user);
        if (!active) return;
        setIsAdmin(adminFlag);
        setAuthUser(user);

        if (!adminFlag) {
          try {
            const loaded = await ensureUserProfile(user);
            if (active) setProfile(loaded);
          } catch (err) {
            console.error('Failed to load user profile:', err);
            if (active) setProfile(null);
          }
        } else {
          setProfile(null);
        }
      } else {
        setAuthUser(null);
        setProfile(null);
        setIsAdmin(false);
      }
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const saveProfile = useCallback(
    async (updates) => {
      if (!authUser?.uid) return null;
      const updated = await updateUserProfile(authUser.uid, updates);
      setProfile(updated);
      return updated;
    },
    [authUser?.uid]
  );

  const signOut = useCallback(async () => {
    await signOutUser();
    setAuthUser(null);
    setProfile(null);
    setIsAdmin(false);
  }, []);

  const value = useMemo(
    () => ({ authUser, profile, isAdmin, loading, saveProfile, signOut }),
    [authUser, profile, isAdmin, loading, saveProfile, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../api/client';
import { useTranslation } from 'react-i18next';
import { setDomTranslationLanguage } from '../i18n/domTranslator';

const AuthContext = createContext(null);

const CANONICAL_ROLE_MAP = {
  admin: 'admin',
  system_admin: 'admin',
  zone_officer: 'zone_officer',
  zone_expert: 'zone_officer',
  woreda_officer: 'woreda_officer',
  kebele_officer: 'kebele_officer',
  distributer: 'distributer',
  storekeeper: 'distributer',
  store_manager: 'distributer'
};

export const getCanonicalRole = (role) => {
  if (!role) return '';
  return CANONICAL_ROLE_MAP[String(role).trim().toLowerCase()] || String(role).trim().toLowerCase();
};

export const AuthProvider = ({ children }) => {
  const { i18n } = useTranslation();
  const [currentLanguage, setCurrentLanguage] = useState(() => {
    const saved = localStorage.getItem('language');
    return saved === 'am' || saved === 'en' ? saved : (i18n.language === 'am' ? 'am' : 'en');
  });
  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('token') || null);
  const [loading, setLoading] = useState(true);

  const applyLanguage = (lng) => {
    const normalized = lng === 'am' ? 'am' : 'en';
    i18n.changeLanguage(normalized);
    localStorage.setItem('language', normalized);
    setCurrentLanguage(normalized);
    setDomTranslationLanguage(normalized);
  };

  useEffect(() => {
    setDomTranslationLanguage(currentLanguage);
  }, [currentLanguage]);

  useEffect(() => {
    const verifyUser = async () => {
      if (token) {
        try {
          const res = await api.get('/auth/me');
          if (res.data.success) {
            setUser(res.data.data);
            localStorage.setItem('user', JSON.stringify(res.data.data));
            const savedLang = localStorage.getItem('language');
            if (!savedLang && res.data.data.language && ['en', 'am'].includes(res.data.data.language)) {
              applyLanguage(res.data.data.language);
            }
          }
        } catch {
          logout(false);
        }
      }
      setLoading(false);
    };

    verifyUser();
  }, [token]);

  const login = async (username, password) => {
    const res = await api.post('/auth/login', { username, password });
    if (res.data.success) {
      const { token: newToken, user: newUser } = res.data.data;
      setToken(newToken);
      setUser(newUser);
      localStorage.setItem('token', newToken);
      localStorage.setItem('user', JSON.stringify(newUser));
      const savedLang = localStorage.getItem('language');
      if (!savedLang && newUser.language && ['en', 'am'].includes(newUser.language)) {
        applyLanguage(newUser.language);
      }
      return newUser;
    }
    throw new Error(res.data.message || 'Login failed');
  };

  const logout = (notifyServer = true) => {
    const shouldNotify = notifyServer !== false;
    const activeToken = token || localStorage.getItem('token');
    if (shouldNotify && activeToken) {
      api
        .post('/auth/logout', {}, { headers: { Authorization: `Bearer ${activeToken}` } })
        .catch(() => {});
    }
    setUser(null);
    setToken(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  };

  const changeLanguage = (lng) => {
    applyLanguage(lng);
  };

  // Strict RBAC check (Admin does NOT bypass into operational workflows)
  const hasRole = (...roles) => {
    if (!user) return false;
    const userCanonical = getCanonicalRole(user.role);
    return roles.some(r => getCanonicalRole(r) === userCanonical);
  };

  const canonicalRole = getCanonicalRole(user?.role);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        logout,
        changeLanguage,
        currentLanguage,
        hasRole,
        canonicalRole,
        isAdmin: canonicalRole === 'admin'
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

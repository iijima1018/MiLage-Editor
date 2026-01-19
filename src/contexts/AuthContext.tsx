import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

type AuthContextType = {
  username: string | null;
  userId: string | null;
  isAuthenticated: boolean;
  login: (username: string, userId?: string | null) => void;
  logout: () => void;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const SESSION_KEY = 'melage-editor/session';

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [username, setUsername] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  // 起動時にセッションを復元
  useEffect(() => {
    const stored = localStorage.getItem(SESSION_KEY);
    if (stored) {
      try {
        const session = JSON.parse(stored);
        if (session.username) {
          setUsername(session.username);
        }
        if (session.userId) {
          setUserId(session.userId);
        }
      } catch {
        localStorage.removeItem(SESSION_KEY);
      }
    }
  }, []);

  const login = (user: string, id?: string | null) => {
    setUsername(user);
    setUserId(id || null);
    localStorage.setItem(SESSION_KEY, JSON.stringify({ username: user, userId: id || null, loginAt: new Date().toISOString() }));
  };

  const logout = () => {
    setUsername(null);
    setUserId(null);
    localStorage.removeItem(SESSION_KEY);
  };

  return (
    <AuthContext.Provider value={{ username, userId, isAuthenticated: !!username, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

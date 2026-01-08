import React from 'react'
import ReactDOM from 'react-dom/client'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import MelageEditor from './melage-editor'
import LoginPage from './components/LoginPage'

const AppContent: React.FC = () => {
  const { isAuthenticated, username } = useAuth();
  
  if (!isAuthenticated) {
    return <LoginPage />;
  }
  
  return <MelageEditor username={username || 'default_user'} />;
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  </React.StrictMode>,
)
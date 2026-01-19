import React from 'react'
import ReactDOM from 'react-dom/client'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import MelageEditor from './melage-editor'
import LoginPage from './components/LoginPage'

const AppContent: React.FC = () => {
  const { isAuthenticated, username, userId } = useAuth();
  
  if (!isAuthenticated) {
    return <LoginPage />;
  }
  
  return <MelageEditor username={username || 'default_user'} userId={userId} />;
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  </React.StrictMode>,
)

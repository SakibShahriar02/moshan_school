import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './contexts/AuthContext'
import ErrorBoundary from './components/ErrorBoundary'
import './index.css'

// Boot succeeded: clear the index.html boot-guard flag so a future
// stale-bundle blank page can retry again, and reload if a lazily
// loaded chunk disappears after a deploy.
try { sessionStorage.removeItem('mosan-boot-retry') } catch { /* storage unavailable */ }
window.addEventListener('vite:preloadError', () => window.location.reload())

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename="/moshan_school/">
      <AuthProvider>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)

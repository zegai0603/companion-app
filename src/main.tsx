import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles/index.css'
import { ThemeProvider } from './components/ThemeProvider'
import { LanguageProvider } from './lib/i18n'
import { ToastProvider } from './components/ui/toast'
import { migrateCompanionStorage } from './lib/preferences'

migrateCompanionStorage()

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element #root was not found')
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <LanguageProvider>
      <ThemeProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </ThemeProvider>
    </LanguageProvider>
  </React.StrictMode>,
)

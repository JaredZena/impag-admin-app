import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.js'
import { installActivityCapture } from './utils/activity/recorder'

// «Actividad»: tag API calls and catch JS errors from the very first screen.
installActivityCapture()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

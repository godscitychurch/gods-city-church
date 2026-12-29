import { createRoot } from 'react-dom/client'
import '@fontsource-variable/red-hat-display'
import '@fontsource-variable/red-hat-text'
import './index.css'
import App from './App.jsx'
import { demo } from '@api'

createRoot(document.getElementById('root')).render(<App />)
// Only for the "No internet" page.
if (!demo && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})

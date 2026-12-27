import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/viewer.css'
import './styles/search.css'
import './styles/tags.css'
import './styles/assets.css'
import './styles/notes.css'
import './styles/settings.css'
import App from './App.tsx'

const container = document.getElementById('root')
if (!container) throw new Error('#root container is missing from index.html')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

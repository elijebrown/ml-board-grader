import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import GraderApp from './GraderApp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GraderApp />
  </StrictMode>,
)

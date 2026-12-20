import '@fontsource-variable/sora/wght.css'
import '@fontsource-variable/fira-code/wght.css'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createRepository } from './lib/repository.ts'
import { Root } from './Root.tsx'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Root repo={createRepository()} />
  </StrictMode>,
)

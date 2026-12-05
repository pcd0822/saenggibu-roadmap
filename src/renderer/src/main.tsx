import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import './styles/tokens.css'
import './styles/app.css'
import { App } from './App'
import type { Api } from '../../preload'

declare global {
  interface Window {
    api: Api
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)

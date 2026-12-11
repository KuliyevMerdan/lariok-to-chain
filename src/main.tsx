import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './ui/App'
import { game } from './state/gameStore'

void game.init()
// dev only: lets scripts and the console drive the game (window.__game.state, __game.newGame(seed))
if (import.meta.env.DEV) Object.assign(window, { __game: game })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

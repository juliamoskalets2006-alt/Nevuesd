/**
 * Точка входа фронта: подключает шрифт и стили и монтирует приложение в <div id="root"> из index.html.
 *
 * AI: Montserrat — бесплатный аналог Proxima Nova из макета (лицензия OFL). Ставится
 * пакетом @fontsource, файлы шрифта входят в сборку — браузер за ними в интернет не ходит,
 * поэтому тесты и e2e остаются без внешней сети.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/montserrat/400.css'
import '@fontsource/montserrat/600.css'
import '@fontsource/montserrat/700.css'
import '@fontsource/montserrat/800.css'
import App from './App.tsx'
import AuthProvider from './auth/AuthProvider.tsx'
import './index.css'

const root = document.getElementById('root')
if (!root) {
  throw new Error('В index.html нет элемента #root — приложению некуда монтироваться')
}

createRoot(root).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)

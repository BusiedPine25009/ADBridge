// Точка входа React: создание корневого компонента, подключение маршрутизации, темы и стилей.
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AppearanceProvider } from './Appearance/AppearanceSettings'

// Порядок подключения сохраняет каскад стилей прежней версии.
import './Styles/workspace-records.css'
import './Styles/collaboration.css'
import './Styles/support.css'
import './Styles/admin.css'
import './Styles/chats.css'
import './Styles/appearance.css'
import './Styles/placement-examples.css'
import './Styles/work-layout.css'
import './Styles/style.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter><AppearanceProvider><App /></AppearanceProvider></BrowserRouter>
  </React.StrictMode>,
)

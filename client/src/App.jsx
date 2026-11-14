import { Navigate, Route, Routes } from 'react-router-dom'
import Landing from './pages/Landing.jsx'
import Home from './pages/Home.jsx'
import AppLayout from './components/AppLayout.jsx'
import AuthGateModal from './components/AuthGateModal.jsx'
import PlaceholderPage from './components/PlaceholderPage.jsx'
import { ALL_PAGES } from './lib/menu.js'

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />

        <Route element={<AppLayout />}>
          <Route path="/home" element={<Home />} />
          {ALL_PAGES.map((page) => (
            <Route
              key={page.path}
              path={page.path}
              element={<PlaceholderPage title={page.title} description={page.description} />}
            />
          ))}
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <AuthGateModal />
    </>
  )
}
import { Navigate, Route, Routes } from 'react-router-dom'
import Landing from './pages/Landing.jsx'
import Home from './pages/Home.jsx'
import Feedback from './pages/Feedback.jsx'
import PostFeedback from './pages/PostFeedback.jsx'
import MyPosts from './pages/MyPosts.jsx'
import PollLiveTest from './pages/PollLiveTest.jsx'
import AppLayout from './components/AppLayout.jsx'
import AuthGateModal from './components/AuthGateModal.jsx'
import PlaceholderPage from './components/PlaceholderPage.jsx'
import { ALL_PAGES } from './lib/menu.js'

// Paths that already have a real page. Everything else in the menus is still a placeholder.
const REAL_PAGES = new Set(['/feedback', '/feedback/top', '/feedback/new', '/feedback/mine'])

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/" element={<Landing />} />

        <Route element={<AppLayout />}>
          <Route path="/home" element={<Home />} />
          <Route path="/feedback" element={<Feedback />} />
          <Route path="/feedback/top" element={<Feedback />} />
          <Route path="/feedback/new" element={<PostFeedback />} />
          <Route path="/feedback/mine" element={<MyPosts />} />
          <Route path="/polls/live-test" element={<PollLiveTest />} />
          {ALL_PAGES.filter((page) => !REAL_PAGES.has(page.path)).map((page) => (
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
import { Route, Routes, useLocation } from 'react-router-dom'
import Landing from './pages/Landing.jsx'
import Home from './pages/Home.jsx'
import Feedback from './pages/Feedback.jsx'
import PostFeedback from './pages/PostFeedback.jsx'
import MyPosts from './pages/MyPosts.jsx'
import Polls from './pages/Polls.jsx'
import PollDetail from './pages/PollDetail.jsx'
import CreatePoll from './pages/CreatePoll.jsx'
import CampusMap from './pages/CampusMap.jsx'
import BuildingList from './pages/BuildingList.jsx'
import NearMe from './pages/NearMe.jsx'
import Notifications from './pages/Notifications.jsx'
import Issues from './pages/Issues.jsx'
import IssueDetail from './pages/IssueDetail.jsx'
import Moderation from './pages/staff/Moderation.jsx'
import AppLayout from './components/AppLayout.jsx'
import StaffLayout from './components/StaffLayout.jsx'
import AuthGateModal from './components/AuthGateModal.jsx'
import PlaceholderPage from './components/PlaceholderPage.jsx'
import { ALL_PAGES } from './lib/menu.js'
import Analytics from './pages/staff/Analytics.jsx'
import Users from './pages/staff/Users.jsx'
import Audit from './pages/staff/Audit.jsx'
import Report from './pages/staff/Report.jsx'
import ManagePolls from './pages/staff/ManagePolls.jsx'
import MyActivity from './pages/MyActivity.jsx'
import Account from './pages/Account.jsx'
import NotFound from './pages/NotFound.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import RequireRole from './components/RequireRole.jsx'
import { HowItWorks, Privacy, Faq } from './pages/About.jsx'
// Paths that already have a real page. Everything else in the menus is still a placeholder.
const REAL_PAGES = new Set([
  '/feedback',
  '/feedback/top',
  '/feedback/new',
  '/feedback/mine',
  '/polls',
  '/polls/upcoming',
  '/polls/completed',
  '/polls/new',
  '/map',
  '/map/buildings',
  '/map/near-me',
  '/notifications',
  '/issues',
  '/issues/in-progress',
  '/issues/fixes',
  '/issues/top',
  '/staff/moderation',
  '/staff/analytics',
  '/staff/users',
  '/staff/audit',
  '/staff/polls',
  '/me/activity',
  '/about',
  '/about/privacy',
  '/about/faq'
])

// Placeholders are split in two: public ones, and Staff Console ones that live inside the staff layout
const PLACEHOLDERS = ALL_PAGES.filter((page) => !REAL_PAGES.has(page.path))
const PUBLIC_PLACEHOLDERS = PLACEHOLDERS.filter((page) => !page.path.startsWith('/staff'))
const STAFF_PLACEHOLDERS = PLACEHOLDERS.filter((page) => page.path.startsWith('/staff'))

function placeholderRoute(page) {
  return (
    <Route
      key={page.path}
      path={page.path}
      element={<PlaceholderPage title={page.title} description={page.description} />}
    />
  )
}

export default function App() {
  const location = useLocation()

  return (
    <ErrorBoundary resetKey={location.pathname}>
      <Routes>
        <Route path="/" element={<Landing />} />

        <Route path="/home" element={<Home />} />
        <Route path="/about" element={<HowItWorks />} />
        <Route path="/about/privacy" element={<Privacy />} />
        <Route path="/about/faq" element={<Faq />} />

        <Route element={<RequireRole />}>
          <Route path="/feedback" element={<Feedback />} />
          <Route path="/feedback/top" element={<Feedback />} />
          <Route path="/polls" element={<Polls />} />
          <Route path="/polls/upcoming" element={<Polls />} />
          <Route path="/polls/completed" element={<Polls />} />
          <Route path="/polls/new" element={<CreatePoll />} />
          <Route path="/polls/:id" element={<PollDetail />} />
          <Route path="/map" element={<CampusMap />} />
          <Route path="/map/buildings" element={<BuildingList />} />
          <Route path="/map/near-me" element={<NearMe />} />
          <Route path="/account" element={<Account />} />
          <Route path="/issues" element={<Issues />} />
          <Route path="/issues/in-progress" element={<Issues />} />
          <Route path="/issues/fixes" element={<Issues />} />
          <Route path="/issues/top" element={<Issues />} />
          <Route path="/issues/:id" element={<IssueDetail />} />
          {PUBLIC_PLACEHOLDERS.map(placeholderRoute)}

          <Route element={<RequireRole roles={['student']} />}>
            <Route path="/feedback/new" element={<PostFeedback />} />
            <Route path="/feedback/mine" element={<MyPosts />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/me/activity" element={<MyActivity />} />
          </Route>

          <Route element={<StaffLayout />}>
            <Route path="/staff/moderation" element={<Moderation />} />
            <Route path="/staff/analytics" element={<Analytics />} />
            <Route path="/staff/analytics/report" element={<Report />} />
            <Route path="/staff/users" element={<Users />} />
            <Route path="/staff/audit" element={<Audit />} />
            <Route path="/staff/polls" element={<ManagePolls />} />
            {STAFF_PLACEHOLDERS.map(placeholderRoute)}
          </Route>
        </Route>

          {/* Any other address: the 404 page, inside the normal layout */}
          <Route path="*" element={<NotFound />} />
      </Routes>

      <AuthGateModal />
    </ErrorBoundary>
  )
}
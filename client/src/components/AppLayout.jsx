import { Outlet } from 'react-router-dom'
import Navbar from './Navbar.jsx'
import GuestBanner from './GuestBanner.jsx'

export default function AppLayout() {
  return (
    <>
      <Navbar />
        <div className="pt-16 print:pt-0">
        <GuestBanner />
        <Outlet />
      </div>
    </>
  )
}
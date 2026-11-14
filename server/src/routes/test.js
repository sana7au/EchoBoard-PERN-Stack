import { Router } from 'express'
import {
  requireAuth,
  requireStudent,
  requireStaff,
  requireAdmin,
  checkNotBanned
} from '../middleware/auth.js'

const router = Router()

router.get('/student-only', requireAuth, requireStudent, (req, res) => {
  res.json({ message: 'Student access granted.', role: req.user.role })
})

router.get('/staff-only', requireAuth, requireStaff, (req, res) => {
  res.json({ message: 'Staff access granted.', role: req.user.role })
})

router.get('/admin-only', requireAuth, requireAdmin, (req, res) => {
  res.json({ message: 'Admin access granted.', role: req.user.role })
})

router.get('/not-banned', requireAuth, requireStudent, checkNotBanned, (req, res) => {
  res.json({ message: 'You are allowed to take part.', role: req.user.role })
})

export default router
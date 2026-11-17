import { Router } from 'express'
import pool from '../db/pool.js'

const router = Router()

// GET /api/buildings (public).
// H11 only needs the list for the optional building picker in the post form.
// H19 extends this file with coordinates, the building summary and the building list page.
router.get('/buildings', async (req, res) => {
  const result = await pool.query('SELECT id, code, name FROM buildings ORDER BY name ASC')

  return res.json({ buildings: result.rows })
})

export default router
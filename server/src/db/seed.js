import bcrypt from 'bcryptjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import pool from './pool.js'
import config from '../config/env.js'

// ---------------------------------------------------------------
// Seed data (edit names freely, keep the codes unique)
// ---------------------------------------------------------------
const departments = [
  { code: 'CS', name: 'Computer Science' },
  { code: 'EE', name: 'Electrical Engineering' },
  { code: 'AERO', name: 'Aerospace Engineering' },
  { code: 'AVN', name: 'Avionics Engineering' },
  { code: 'ME', name: 'Mechanical Engineering' },
  { code: 'MGT', name: 'Management Sciences' }
]

// Placeholder coordinates near Kamra. Replaced with real OpenStreetMap values in H19.
const buildings = [
  { code: 'ADMIN', name: 'Admin Block', latitude: 33.86900, longitude: 72.40100, department: null },
  { code: 'LIB', name: 'Central Library', latitude: 33.86950, longitude: 72.40180, department: null },
  { code: 'CAFE', name: 'Cafeteria', latitude: 33.86870, longitude: 72.40210, department: null },
  { code: 'CSB', name: 'Computer Science Block', latitude: 33.87010, longitude: 72.40090, department: 'CS' },
  { code: 'EEB', name: 'Electrical Engineering Block', latitude: 33.87050, longitude: 72.40170, department: 'EE' },
  { code: 'AEROB', name: 'Aerospace Engineering Block', latitude: 33.87090, longitude: 72.40250, department: 'AERO' },
  { code: 'MGTB', name: 'Management Sciences Block', latitude: 33.86820, longitude: 72.40040, department: 'MGT' },
  { code: 'AUD', name: 'Auditorium', latitude: 33.86840, longitude: 72.40140, department: null },
  { code: 'SPORT', name: 'Sports Complex', latitude: 33.86760, longitude: 72.40260, department: null }
]

// One demo account per role. Password comes from DEMO_PASSWORD or defaults to Demo@1234
const demoUsers = [
  { email: 'student@students.au.edu.pk', role: 'student', department: 'CS' },
  { email: 'moderator@au.edu.pk', role: 'moderator', department: 'CS' },
  { email: 'admin@au.edu.pk', role: 'admin', department: 'CS' }
]

// ---------------------------------------------------------------
// Seed runner. Accepts a pool or a client so reset.js can reuse it inside a transaction.
// ---------------------------------------------------------------
export async function runSeed(db) {
  // Departments
  const departmentIds = {}
  for (const dept of departments) {
    const result = await db.query(
      `INSERT INTO departments (code, name)
       VALUES ($1, $2)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id, code`,
      [dept.code, dept.name]
    )
    departmentIds[result.rows[0].code] = result.rows[0].id
  }

  // Buildings
  for (const building of buildings) {
    const departmentId = building.department ? departmentIds[building.department] : null
    await db.query(
      `INSERT INTO buildings (code, name, latitude, longitude, department_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         latitude = EXCLUDED.latitude,
         longitude = EXCLUDED.longitude,
         department_id = EXCLUDED.department_id`,
      [building.code, building.name, building.latitude, building.longitude, departmentId]
    )
  }

  // Demo accounts (password hashed with bcryptjs)
  const passwordHash = await bcrypt.hash(config.demoPassword, 10)
  for (const user of demoUsers) {
    await db.query(
      `INSERT INTO users (email, password_hash, role, department_id, is_verified)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         role = EXCLUDED.role,
         department_id = EXCLUDED.department_id,
         is_verified = TRUE`,
      [user.email.toLowerCase(), passwordHash, user.role, departmentIds[user.department]]
    )
  }

  console.log(`Seeded ${departments.length} departments, ${buildings.length} buildings, ${demoUsers.length} demo accounts.`)
}

// ---------------------------------------------------------------
// Run directly with: npm run seed
// ---------------------------------------------------------------
const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (isDirectRun) {
  runSeed(pool)
    .then(() => {
      console.log('Seed finished.')
    })
    .catch((error) => {
      console.error('Seed failed:', error.message)
      process.exitCode = 1
    })
    .finally(async () => {
      await pool.end()
    })
}
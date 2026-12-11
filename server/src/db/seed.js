import bcrypt from 'bcryptjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import sequelize from './sequelize.js'
import { Department, Building, User } from './models.js'
import config from '../config/env.js'
import { campusBuildings } from './campusBuildings.js'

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

// One demo account per role. Password comes from DEMO_PASSWORD or defaults to Demo@1234
const demoUsers = [
  { email: 'student@students.au.edu.pk', role: 'student', department: 'CS' },
  { email: 'moderator@au.edu.pk', role: 'moderator', department: 'CS' },
  { email: 'admin@au.edu.pk', role: 'admin', department: 'CS' }
]

// Creates the row, or updates it when a row with the same unique key already exists
async function createOrUpdate(Model, where, values, transaction) {
  const [row, created] = await Model.findOrCreate({ where, defaults: { ...where, ...values }, transaction })

  if (!created) {
    await row.update(values, { transaction })
  }

  return row
}

// ---------------------------------------------------------------
// Seed runner. Pass { transaction } so reset.js can run it inside one transaction.
// ---------------------------------------------------------------
export async function runSeed({ transaction } = {}) {
  // Departments
  const departmentIds = {}

  for (const dept of departments) {
    const row = await createOrUpdate(Department, { code: dept.code }, { name: dept.name }, transaction)
    departmentIds[row.code] = row.id
  }

  // Buildings (from campusBuildings.js). A building with a known code is updated, a new code is added.
  for (const building of campusBuildings) {
    if (building.department && !departmentIds[building.department]) {
      throw new Error(`Building ${building.code} uses an unknown department code: ${building.department}`)
    }

    await createOrUpdate(
      Building,
      { code: building.code },
      {
        name: building.name,
        latitude: building.latitude,
        longitude: building.longitude,
        department_id: building.department ? departmentIds[building.department] : null
      },
      transaction
    )
  }

  // Demo accounts (password hashed with bcryptjs)
  const passwordHash = await bcrypt.hash(config.demoPassword, 10)

  for (const user of demoUsers) {
    await createOrUpdate(
      User,
      { email: user.email.toLowerCase() },
      {
        password_hash: passwordHash,
        role: user.role,
        department_id: departmentIds[user.department],
        is_verified: true
      },
      transaction
    )
  }

  console.log(
    `Seeded ${departments.length} departments, ${campusBuildings.length} buildings, ${demoUsers.length} demo accounts.`
  )
}

// ---------------------------------------------------------------
// Run directly with: npm run seed
// ---------------------------------------------------------------
const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href

if (isDirectRun) {
  sequelize
    .transaction((transaction) => runSeed({ transaction }))
    .then(() => {
      console.log('Seed finished.')
    })
    .catch((error) => {
      console.error('Seed failed:', error.message)
      process.exitCode = 1
    })
    .finally(async () => {
      await sequelize.close()
    })
}
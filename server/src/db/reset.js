import sequelize from './sequelize.js'
import config from '../config/env.js'
import './models.js'
import { runSeed } from './seed.js'

async function resetDatabase() {
  if (config.nodeEnv === 'production') {
    throw new Error('db:reset is blocked when NODE_ENV is production.')
  }

  await sequelize.authenticate()

  // Drop every model table (and its enum types), then rebuild them all from the models
  await sequelize.sync({ force: true })

  // Fill with seed data, all in one transaction
  await sequelize.transaction((transaction) => runSeed({ transaction }))

  // Print a summary so it is easy to see that the rebuild worked
  console.log('\nTables created:')

  const models = Object.values(sequelize.models).sort((a, b) => a.getTableName().localeCompare(b.getTableName()))

  for (const model of models) {
    const total = await model.count()
    console.log(`  ${String(model.getTableName()).padEnd(24)} ${total} rows`)
  }

  console.log('\nDatabase reset complete.')
}

resetDatabase()
  .catch((error) => {
    console.error('Database reset failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await sequelize.close()
  })
import sequelize from './sequelize.js'
import './models.js'
import { runSeed } from './seed.js'

async function initDatabase() {
  await sequelize.authenticate()
  await sequelize.sync()
  await sequelize.transaction((transaction) => runSeed({ transaction }))
  console.log('Database ready.')
}

initDatabase()
  .catch((error) => {
    console.error('Database init failed:', error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await sequelize.close()
  })
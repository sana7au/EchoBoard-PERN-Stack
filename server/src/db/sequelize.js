import { Sequelize } from 'sequelize'
import config from '../config/env.js'

// The database session uses the same time zone as this Node process, so "week", "today" and "from/to" dates mean the
// same thing in both places (the weeks of the heatmap are cut by the database, the labels are made here).
function localOffset() {
  const minutes = -new Date().getTimezoneOffset()
  const sign = minutes < 0 ? '-' : '+'
  const abs = Math.abs(minutes)

  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

// One shared Sequelize instance for the whole server (it owns the PostgreSQL connection pool).
// Attribute names in every model match the column names (snake_case), so the data the routes read
// looks exactly like the rows the old pg queries returned.
export const sequelize = new Sequelize(config.db.database, config.db.user, config.db.password, {
  host: config.db.host,
  port: config.db.port,
  dialect: 'postgres',
  timezone: localOffset(),
  logging: false,
  pool: { max: 10, min: 0, idle: 30000, acquire: 30000 },
  define: { timestamps: false, freezeTableName: true }
})

export default sequelize
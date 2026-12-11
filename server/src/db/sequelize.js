import { Sequelize } from 'sequelize'
import config from '../config/env.js'

// One shared Sequelize instance for the whole server (it owns the PostgreSQL connection pool).
// Attribute names in every model match the column names (snake_case), so the data the routes read
// looks exactly like the rows the old pg queries returned.
export const sequelize = new Sequelize(config.db.database, config.db.user, config.db.password, {
  host: config.db.host,
  port: config.db.port,
  dialect: 'postgres',
  logging: false,
  pool: { max: 10, min: 0, idle: 30000, acquire: 30000 },
  define: { timestamps: false, freezeTableName: true }
})

export default sequelize
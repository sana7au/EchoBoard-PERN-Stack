# EchoBoard

Your campus. Your voice. Real change.

Anonymous campus feedback platform (PERN: PostgreSQL, Express, React, Node.js).

Project layout:

- `client/` React frontend built with Vite and Tailwind CSS.
- `server/` Express backend with PostgreSQL.
- `package.json` Root scripts: `dev`, `db:reset`, `seed`.

## Commands

- `npm run dev` starts client (5173) and server (5000) together.
- `npm run db:reset` drops and rebuilds the database, then seeds it.
- `npm run seed` re-runs only the seed data.
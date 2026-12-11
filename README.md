# EchoBoard
Anonymous campus feedback platform (React + Express + PostgreSQL).

## Requirements
Node.js 20+, PostgreSQL 14+ (pgAdmin), npm.

## Setup
1. Create a database named echoboard_db in pgAdmin.
2. Copy server/.env.example to server/.env and fill DB_*, JWT_SECRET, HMAC_SECRET (two different 32+ character strings).
3. In the project root run: npm install, then npm install --prefix server, then npm install --prefix client
4. npm run db:reset (creates tables, departments, buildings, demo accounts)
5. Run scripts/seed_demo.sql in pgAdmin Query Tool (300 demo posts, issues, polls)
6. npm run dev  (client http://localhost:5173, server http://localhost:5000)

## Demo accounts (password Demo@1234)
student@students.au.edu.pk, moderator@au.edu.pk, admin@au.edu.pk
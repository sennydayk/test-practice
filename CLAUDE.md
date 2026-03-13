# CLAUDE.md

## Project Overview

Next.js 16 full-stack starter with TypeScript, Tailwind CSS, and Prisma ORM.

- **Framework**: Next.js 16.1.6 (App Router)
- **Language**: TypeScript 5 (strict mode)
- **Styling**: Tailwind CSS 4
- **ORM**: Prisma 7.5.0 with SQLite

## Commands

```bash
# Development
npm run dev          # Start dev server on :3000

# Build & Production
npm run build        # Production build
npm run start        # Start production server

# Linting
npm run lint         # Run ESLint

# Database (Prisma)
npm run prisma:generate   # Generate Prisma client
npm run prisma:migrate    # Run migrations (dev)
npm run prisma:studio     # Open Prisma Studio GUI
```

## Architecture

- `app/` — Next.js App Router (server components by default)
- `prisma/schema.prisma` — Database schema
- `prisma/migrations/` — Migration history
- `generated/prisma/` — Auto-generated Prisma client (do not edit)

## Database

- Provider: SQLite (development)
- Connection via `DATABASE_URL` environment variable
- Prisma client output: `generated/prisma/`

Current models: `User` (id, email, name, createdAt, updatedAt)

## Environment Variables

Create a `.env` file at the project root:

```
DATABASE_URL="file:./dev.db"
```

## Path Aliases

- `@/*` maps to the project root

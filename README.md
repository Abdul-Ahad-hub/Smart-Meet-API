# SmartMeet API (`Smart-Meet-API`)

Backend service for **SmartMeet** — an intelligent video conferencing and real-time participant engagement analytics platform built with **Express**, **Apollo GraphQL**, **Prisma (PostgreSQL)**, **Stream Video & Chat SDK**, and **Brevo Email**.

## Project Background

This project originally began as a university Final Year Project (FYP), with the original repository hosted at:
- **Original FYP Backend:** https://github.com/BSEF22M020/Backend
- **Original FYP Frontend:** https://github.com/BSEF22M020/Front

Now that university is complete, this repository is the **actively enhanced and maintained continuation** by the primary developer (**[Abdul-Ahad-hub](https://github.com/Abdul-Ahad-hub)**), featuring hardened authentication, Stream call lifecycle fixes, reliable engagement reporting, GraphQL security improvements, and production build fixes.

## Tech Stack

- **Runtime:** Node.js + TypeScript (ESM)
- **HTTP & GraphQL:** Express 5 + Apollo Server 4
- **Database & ORM:** PostgreSQL + Prisma
- **Video & Chat:** `@stream-io/node-sdk`
- **Email:** `@getbrevo/brevo`

## Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your credentials:
   ```bash
   cp .env.example .env
   ```

3. **Generate Prisma client & run migrations:**
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```

4. **Run in development or production:**
   ```bash
   # Development
   npm run dev

   # Production build
   npm run build
   npm start
   ```

## Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Secret key for signing JWT auth tokens |
| `STREAM_API_KEY` | Stream Video/Chat API key |
| `STREAM_API_SECRET` | Stream Video/Chat API secret |
| `BREVO_API_KEY` | Brevo transactional email API key |
| `SENDER_EMAIL` | Verified sender email address in Brevo |
| `CV_MODULE_LINK` | Base URL of the external CV engagement inference service (optional) |
| `PORT` | Server port (defaults to `4000`) |

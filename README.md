# Laser Job Calculator & Workshop Suite (MVC + EJS v2.0)

A full-stack laser cutting & engraving quoting and workshop management platform refactored into a clean **Model–View–Controller (MVC)** architecture with **EJS** server-side templates, **Express.js**, and **PostgreSQL**.

## MVC Project Structure

```text
laser-cut-calculator/
├── src/
│   ├── server.js                    # Express bootstrap, EJS engine, sessions & middleware
│   ├── config/                      # (Optional future config)
│   ├── db/
│   │   ├── pool.js                  # PostgreSQL connection pool
│   │   ├── schema.sql               # 10 relational tables + safe v1->v2 migrations
│   │   ├── defaults.js              # Currencies, rates, 3 machines, 9 materials
│   │   └── init.js                  # Schema initializer & legacy backfill
│   ├── models/                      # M — All SQL queries & row formatters
│   │   ├── workshopModel.js
│   │   ├── userModel.js
│   │   ├── passwordResetModel.js
│   │   ├── settingsModel.js
│   │   ├── machineModel.js
│   │   ├── materialModel.js
│   │   ├── clientModel.js
│   │   ├── quoteModel.js
│   │   ├── attachmentModel.js
│   │   └── analyticsModel.js
│   ├── controllers/                 # C — Validation, business logic & responses
│   │   ├── pageController.js        # Renders EJS views (app, login, print, ticket, share, error)
│   │   ├── authController.js
│   │   ├── settingsController.js
│   │   ├── machineController.js
│   │   ├── materialController.js
│   │   ├── clientController.js
│   │   ├── quoteController.js
│   │   ├── publicQuoteController.js
│   │   ├── analyticsController.js
│   │   └── teamController.js
│   ├── views/                       # V — EJS Templates & reusable partials
│   │   ├── partials/                # head, sidebar, mobile-topbar, toasts, modals & sections
│   │   └── pages/                   # index, login, reset-password, print, ticket, share, error
│   ├── routes/                      # Thin routers mapping URLs -> Controllers
│   │   ├── pageRoutes.js
│   │   ├── authRoutes.js
│   │   ├── settingsRoutes.js
│   │   ├── machineRoutes.js
│   │   ├── materialRoutes.js
│   │   ├── clientRoutes.js
│   │   ├── quoteRoutes.js
│   │   ├── publicQuoteRoutes.js
│   │   ├── analyticsRoutes.js
│   │   └── teamRoutes.js
│   ├── middleware/
│   │   └── auth.js                  # requireApiAuth, requirePageAuth, requireAdmin
│   └── lib/
│       ├── calculator.js            # Shared cost & nesting calculation engine
│       └── pdf.js                   # Server-side PDF generator (pdfkit)
├── public/                          # Static assets only (CSS + client JS)
│   ├── css/styles.css
│   └── js/                          # app, auth, reset-password, share, print-actions, i18n, engine, cad-analyzer
└── tests/
    ├── calculator.test.js           # 7 formula & nesting unit tests
    ├── cad-analyzer.test.js         # SVG & DXF parser unit tests
    └── api.integration.test.js      # PostgreSQL API integration tests
```

## Quick Start

1. **Install dependencies:** `npm install`
2. **Create a PostgreSQL database** (e.g., `CREATE DATABASE laser_calculator;`).
3. **Configure `.env`:**
   ```powershell
   Copy-Item .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
   Set `DATABASE_URL` and `SESSION_SECRET` in `.env` (plus `PG_SSL=true` for cloud Postgres).
4. **Initialize / migrate tables:** `npm run db:init`
5. **Run tests:** `npm test`
6. **Start the server:** `npm run dev` and open `http://localhost:3000`.


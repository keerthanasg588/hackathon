# Project Rules — Shivamogga Smart Auto-Rickshaw Management

## Core Rules
- Plain JavaScript only (no TypeScript unless explicitly approved).
- Architecture: React (Vite + Tailwind + React Router + Axios) → Express REST API → Mongoose → MongoDB Atlas.
- Frontend must NEVER connect directly to MongoDB Atlas.
- Do NOT install MongoDB locally. Always use MongoDB Atlas.
- Never commit `.env` files, database passwords, JWT secrets, or API keys. Only commit `.env.example`.
- Use `bcryptjs` (pure JS bcrypt implementation) for password hashing so Windows installs never fail on native builds.

## Domain & Official Judging Criteria Rules
- Demo route: **Shivamogga City Bus Stand → Kuvempu University**.
- Standardized fare: **₹40/km** stored in MongoDB Atlas (`FareConfiguration`), with **₹3/km** commission (`driverNet = ₹37/km`). Never hardcode only in the frontend; backend always computes fares from the active `FareConfiguration`.
- Clearly label:
  - **DEMO MAP MODE** whenever Google Maps API key is not configured or fails.
  - **Demo / Simulated Payment** for simulated prepaid bookings.
  - **Demo WhatsApp Bot Simulation** for simulated WhatsApp booking.
  - **Simulated GPS Alert** when testing route deviation / SOS alerts without live device tracking.
- **QR Verification (`SCAN → VERIFY → TRAVEL`)**: QR codes must contain ONLY an opaque secure verification token. Never embed personal/sensitive info directly in a QR payload.
- Only **APPROVED** drivers and vehicles with **non-expired** licences and permits can be assigned to passenger bookings.
- Enforce **night-duty limit** on driver bookings/availability during night hours (configured in `FareConfiguration`).
- **Police** and **Admin** accounts are seeded only — never allow public registration for `POLICE` or `ADMIN` roles.
- Strict trip state machine: `REQUESTED → ACCEPTED → STARTED → COMPLETED` (or `CANCELLED` where valid). Never allow invalid transitions.
- One rating per completed trip (enforce unique DB index on `trip`).
- Display prominent **Emergency Helpline** banner (`112` / Traffic Police / Demo Helpline).

## Quality & Security Rules
- No placeholders, TODOs, dead buttons, or fake API responses presented as live.
- Validate all inputs on the backend and protect private routes with JWT + role + ownership checks.
- Never claim a feature works unless it has been actually run and tested.
- Keep commits clean after each tested stage.
- Ask before deleting files, resetting data, or installing system-level software.
- If time runs short (5-hour hackathon, final 20% reserved for testing/demo prep), cut optional extras (OCR, AI tagging, WebSockets, heatmaps) first — never core quality.

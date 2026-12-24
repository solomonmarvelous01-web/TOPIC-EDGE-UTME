# TopicEdge UTME — Security Specification

## Access Control & Role-Based Authorization
- **Admins:** Strictly gated in `firestore.rules` to verified accounts (`request.auth.token.email_verified == true`) matching `solomonmarvelous01@gmail.com` or having an `admins/{uid}` record.
- **Students:** Cannot self-assign `role: 'admin'`, modify other students' profiles/payments/attempts, approve their own payments, or write `entitlements`/`audit_logs`.
- **Subjects / Topics / Questions:** Publicly readable only for approved/free items; all mutations require `isAdmin()`.

## Server-Side Secrets & File Handling
- **`GEMINI_API_KEY`:** Read strictly inside `server.ts` for `POST /api/ai/generate-questions`. Never exposed to client code. Generated items are returned as `sourceType: 'ai_possible'`, `status: 'draft'`.
- **Payment Proof Uploads (`POST /api/payments/proof`):** Accepts JPEG/PNG base64 data URLs only, enforces 5 MB cap, verifies file magic bytes (`FF D8 FF` / `89 50 4E 47`), sanitizes filename, confines writes inside `data/proofs/` via `path.resolve` + prefix check, and serves with `X-Content-Type-Options: nosniff`.
- **Server-Synced Countdown:** `GET /api/server-time` anchors the 30-minute payment window. Expiration never unlocks subjects automatically.

## Client Rendering & Computation Safety
- **Calculator:** Uses a pure recursive-descent parser (`src/utils/mathParser.ts`) with zero `eval()` or `new Function()`.
- **Math Notation:** `MathText.tsx` renders LaTeX via KaTeX DOM API (`katex.render`) with `trust: false` and no `dangerouslySetInnerHTML`.

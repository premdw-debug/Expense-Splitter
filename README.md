# Expense Splitter

A mobile-first, installable web app (PWA) for IIT Roorkee hostel groups to split and settle shared bills with zero rounding errors. Built for **Tinkering Lab IITR Winter Open Projects 2026**.

## Live Demo & Media
- **Live app:** https://expense-splitter-ashen-eta.vercel.app
- **2-minute demo video:** *(add video link)*
- **Screenshots:** *(add mobile screenshots at 360 px width: Home, Group, Add Expense, Settle Up, Breakdown)*

## Features
- **Auth & onboarding:** Google sign-in and passwordless email magic link via Supabase Auth; safe internal redirect validation; validated UPI IDs (`name@bank`) in Profile.
- **Groups & invites:** **Groups** dashboard shows net balance, money owed to you, and money you owe as separate cards, with a desktop sidebar group switcher (and mobile `Switch group` modal). Create and Join dialogs, WhatsApp invite links, **Join QR**, and short 8-character uppercase join codes (no `0/O`, `1/I/L` lookalikes) with optional **1-day, 7-day, or never** expiry; creators can remove members (preserving ledger rows if they have history), regenerate codes, and **delete groups** (exact name confirmation via **More → Group settings**); settled members with no pending payments can **leave groups**.
- **Unclaimed members & claims:** Add hostel mates without accounts yet; they can request to claim their name later, and the group creator sees the claimant's name/email before approving or rejecting.
- **Expenses & splits:** Equal, exact, percentage, and **shares** (`2:1:1`) splits stored in **whole paise** (no floating-point rupee math). The review shows final amounts per participant and marks anyone allocated a leftover paisa (`+1 paisa`), with deterministic join-order ties (`created_at`, then `id`) and `BigInt` overflow protection. Auto-focuses Amount and defaults blank titles to the selected category.
- **Ledger filters & CSV export:** Filter expenses by inclusive date range, category, and payer (URL-synced) with matching subtotal. Export either the full group CSV or an **expenses-only filtered CSV** (formula-injection safe, UTF-8 BOM for Excel).
- **Idempotency & edit safety:** Unique `request_key` plus synchronous double-submit blocking (`createPaymentRecorder`) prevents duplicate expenses/settlements on double-taps or network retries; mismatched retries fail loudly. Optimistic locking (`updated_at`) prevents silent concurrent overwrites and stale deletes.
- **History, audit breakdown & export:** Searchable **Activity** page with filter chips (`All`, `Expenses`, `Payments`, `Members`, `Deleted`), inline Before/After edit snapshots (including `spent_on` and `category`), paginated loading (50/page), a **Deleted** expenses view, and a **"Why this balance?"** line-item proof.
- **Settle-Up, WhatsApp & UPI:** Switch between **Greedy** and **Exact** minimum-transfer modes. The suggested payer can open a UPI app (`upi://pay`), show the payment QR, or copy the UPI ID (opening UPI doesn't verify or record a transfer). Recording requires confirmation and distinguishes auto-confirmed vs pending settlements; authorized recipients confirm or reject separately. WhatsApp reminders remain available.
- **Dark mode, pagination & PWA:** Persistent **Light / Dark** mode respecting system preference, offline notice bar, paginated `fetchAll` queries bypassing Supabase's 1,000-row cap, and installable app shell (network-first navigation, no offline editing via `networkMode: 'always'`).

## Tech Stack
| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React 18 + Vite + TypeScript | Fast dev/build, strict typing on money logic |
| Styling | Tailwind CSS v4 | Mobile-first 360 px layout with minimal CSS |
| Routing & Data | React Router v7 + TanStack Query | Clean routes, caching, `networkMode: 'always'` |
| Backend & Auth | Supabase (PostgreSQL + Auth + RLS) | Zero separate server; DB enforces invariants |
| Hosting | Vercel | SPA rewrite & no-cache `/sw.js` via `vercel.json` |
| Tests | Vitest (42 unit & UI tests) | Covers splits (equal/exact/%/shares), balances, settle-up, breakdown, CSV export (full + filtered), payment double-submit guard, UPI validation, pagination, redirects, and workflow views |

## Database Schema
All writes that affect money or access go through `SECURITY DEFINER` RPCs. Row Level Security (RLS) is enabled on every table—outsiders and pending claims (`pending_user_id`) have **no** access to group data or peers' UPI IDs.

```mermaid
erDiagram
  profiles ||--o{ members : "claimed by"
  groups ||--o{ members : "has"
  groups ||--o{ expenses : "tracks"
  groups ||--o{ settlements : "records"
  groups ||--o{ activity : "logs"
  members ||--o{ expenses : "paid_by"
  members ||--o{ splits : "owes"
  members ||--o{ settlements : "from / to"
  expenses ||--o{ splits : "divided into"

  profiles {
    uuid id PK
    text name
    text upi_id
  }
  groups {
    uuid id PK
    text name
    text invite_code UK
    timestamptz invite_expires_at
    uuid created_by
  }
  members {
    uuid id PK
    uuid group_id FK
    uuid user_id
    uuid pending_user_id
    text display_name
  }
  expenses {
    uuid id PK
    uuid group_id FK
    uuid paid_by FK
    bigint amount_paise
    text split_type
    date spent_on
    text category
    uuid request_key UK
    timestamptz deleted_at
  }
  splits {
    uuid expense_id PK
    uuid member_id PK
    bigint share_paise
    numeric input_value
  }
  settlements {
    uuid id PK
    uuid group_id FK
    uuid from_member FK
    uuid to_member FK
    bigint amount_paise
    text status
    uuid request_key UK
    timestamptz confirmed_at
    uuid confirmed_by
  }
  activity {
    uuid id PK
    uuid group_id FK
    uuid actor
    text action
    jsonb details
  }
```

## Settle-Up Algorithms
**Balance formula:** `paid − shares + confirmed settlements sent − confirmed settlements received`. Positive means others owe you; every group's balances always sum to **0 paise**.

- **Greedy (`greedySettleUp`):** Repeatedly matches the largest debtor with the largest creditor. Guaranteed at most $n - 1$ transfers for $n$ people.
- **Exact (`exactSettleUp`):** Uses an **$O(n \cdot 2^n)$ bitmask dynamic programme** (up to 15 non-zero balances; falls back to Greedy above 15) to partition people into the maximum number of zero-sum subgroups ($k$). Minimum transfers = $n - k$. Transfers inside each subgroup are reconstructed from the optimal removal chain.

**Demo test case** (`A: +6, B: +4, C: −4, D: −3, E: −3` rupees):
- **Greedy:** 4 transfers (₹4 C→A, ₹3 D→B, ₹2 E→A, ₹1 E→B)
- **Exact:** 3 transfers (subgroups `{B: +4, C: −4}` → ₹4 C→B; `{A: +6, D: −3, E: −3}` → ₹3 D→A, ₹3 E→A)

## Run Locally
1. Create a Supabase project and run the SQL migrations **in exact order** in the SQL Editor:
   `001_initial_schema.sql` → `002_grants.sql` → `003_security_and_phase2.sql` → `004_phase3_settle_up.sql` → `005_fixes.sql` → `006_snapshot_date_category.sql` → `007_join_code_expiry.sql` → `008_revoke_anon_rpc_execute.sql` → `009_soft_delete_optimistic_lock.sql` → `010_shares_split_type.sql` → `011_delete_and_leave_group.sql`.
2. Under **Authentication → URL Configuration**, set your Site URL to `http://localhost:5173` and add `http://localhost:5173/**` (plus your Vercel URL after deploy) to Redirect URLs. Enable Google OAuth if needed (email magic link works without it).
3. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never put the `service_role` key in the frontend or Git).
4. Install, run, and verify:
   ```bash
   npm install
   npm test       # 42 unit & UI tests
   npm run build  # TypeScript check + production build
   npm run dev    # http://localhost:5173
   ```

## Deploy (Vercel)
Import your repository in Vercel (Production Branch: `app`) with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set under **Environment Variables**. `vercel.json` handles SPA deep-link rewrites and keeps `/sw.js` uncached so PWA updates ship immediately. Always run new SQL migrations **before** deploying matching frontend code.

## Known Limits
- No offline editing, receipt scanning, chat, or multi-currency support.
- Anyone with a live invite link or code can join immediately; the creator can remove members or generate a new code.
- `upi://pay` deep links depend on the user's installed UPI app; QR code and Copy UPI ID are built-in fallbacks.
- Automated Playwright E2E test is not added yet (requires a test Supabase project and auth fixture).

## What Testers Changed
*(Fill in after testing with 4+ friends and 30+ realistic expenses.)*

# EDI — Equivalent Disposable Income

Compare life/work scenarios by their **EDI / hour**:

```
EDI       = net income − scenario-specific expenses
EDI/hour  = EDI ÷ irreducible hours (work, commute, prep, …)
```

## Run

```bash
npm install
npm run dev      # http://localhost:5178
```

## How it works

- **Projects:** everything lives in a project, which has its own Library, Scenarios and Analysis.
  *New Project* (top left) asks for a unique name and an optional description and opens a blank
  project; the folder button (or the project name pill) lists your projects, newest edit first,
  to open, rename or delete them. Existing data from older versions opens as "My project".
- **Import cards:** the *Import* button beside the *Library* title opens the importer. Pick another of
  your projects, tick the cards you want (the header counts `2/5` selected per section) and press
  *Import*; the copies get new ids, and clashing names get a suffix such as "Rent (2)".
- **Library (left):** design Income, Expense and Hours cards. Each card has a value + frequency;
  the (+) menu adds **Variables**, and any field accepts `=formula` (e.g.
  `=Fuel Price * Distance / 100 * Efficiency`, `[Name]` for odd names, `12%`,
  `min/max/round/abs/floor/ceil/sqrt/pow`). While typing a formula, matching names are suggested
  below the box: Enter or Tab completes, ↑/↓ choose, Esc closes; on touch screens tap one.
  Circular references are detected and flagged. The dashed (+) button at the bottom of each
  section adds a card.
- **Scenarios (right):** the `+` tab after the scenario tabs adds a scenario; drag cards by their grip into the matching zone
  (type-enforced). Dropped cards are **linked** copies. Linked copies are editable in place: an edit changes the library card
  and every linked copy. Click the chain icon to unlink and customise; re-drag from the library to
  get a linked copy again. The *Hours* zone shows a 0–80+ h/week meter coloured by how busy that is
  (Light, Moderate, Full-time, Full / active, Busy, Very busy, Maxed).
- **Scenario variables:** the *Variables* zone below *Hours* holds values that belong to one
  scenario, such as `Distance` or `Minutes each way`. A card formula may use a name it doesn't
  define itself; each scenario supplies the value, so one *Gas* card serves every commute. In the
  library such cards show *Per scenario: Distance*. Adding the card to a scenario that lacks the
  variable creates it (empty) and focuses it. Names used by the scenario's cards or variable
  formulas that don't exist yet appear as dashed *Missing* chips (`+ Rate`); click one to add it,
  or *Add all*. A card's own fields win over a scenario variable with the same name.
- **Limits:** income, expense and hours values can't be negative (flagged, counted as 0). A
  scenario's hours can't exceed 168 h/week (24 h × 365 days a year); above that EDI / hour isn't
  computed. A negative EDI is allowed and shown in red with ⚠.
- **Tax:** pick a nation (Canada / U.S.) and province / state with the flag pills in the top bar.
  Every scenario follows that default; change it in the scenario's *Incomes* zone and the scenario
  gets a suffix such as "(Ontario 🏳)" or "(U.S. 🏳, Maine 🏳)". Setting it back to the default
  re-links it and drops the suffix. Income marked *Taxable* is taxed with 2026 federal + provincial /
  state brackets (see *Tax data* below); the *Income tax* card shows the breakdown.
- **One-time cards and Periods of Interest:** income and expense cards can be *One-time* (a lump
  sum, such as a signing bonus or a moving cost) with an optional date. A scenario becomes
  time-aware only when you set its *Period of interest*: the pill in the scenario header opens a
  picker that starts coarse (quick picks such as *This year*, or a year / month plus a duration like
  "2026 · 4 months") and offers an exact start day or an *Until date* only when you need them.
  One-time cards are spread over that period as an equivalent rate, so every per-week / month / year
  figure and EDI / hour includes them, and the footer also shows EDI for the whole span. An undated
  card counts at the period's start; a date outside the period is flagged and not counted. On a
  linked copy the date is this scenario's own (marked *this scenario*; × goes back to the library
  card's date), and unlinking keeps it. A
  scenario with one-time cards but no period can't be computed (shown "—" with ⚠ and a *Set period*
  link). One-time amounts aren't taxed yet.
- **Analysis:** side-by-side columns (at least 3; drop a scenario in to add one). Each shows
  EDI / hour and, beside it, *Total EDI* for the selected period, plus net income, expenses, EDI and
  the same busyness meter for hours (h/week and tier, with the period's hours as a hint). Drag a column onto another to swap, onto the pool or the
  top rack to take it off stage; drag scenarios from the top rack or pool into a column.
- **Export as… PDF / PNG:** the *Export as…* button above the Analysis stage (or ☰ → *Export as…*)
  generates a light, print-friendly report of the scenarios on stage, in stage order, branded
  "EDI — Equivalent Disposable Income Group". The PDF is A4 landscape, three scenarios per row,
  with rows never split across pages.
- **Sharing:** the share button (top right) or ☰ → *Share project…* builds a link that contains the
  whole project (cards, scenarios, tax locations, Analysis stage), compressed into the URL fragment
  (`#p=…`), so nothing is uploaded. It can also be shown as a QR code. Opening a link offers to
  open it as a new project or add the shared scenarios to the open one.
- **First visit:** new visitors start empty (no cards or scenarios; tax location New Brunswick,
  Canada) and see a welcome with *Get started* or *Take the tour*, five tooltips over the real UI.
  The tour is also in the ☰ menu, and ☰ → *Load sample data* loads the example project.
- Everything persists in `localStorage` without an account; the ☰ menu exports the open project
  as JSON and imports a JSON file as a new project. *Login with Google* (in the New Project and
  project list dialogs) syncs projects across devices; see *Accounts & sync* below.

Source: `src/formula.ts` (parser), `src/calc.ts` (card & scenario maths), `src/store.ts` (state),
`src/components/*` (UI), `src/styles.css` (glass + per-component hue cycling).

## Deploy (Vercel)

The app is a static Vite build; `vercel.json` pins the settings.

1. In Vercel: **Add New → Project → Import** `Strait-Gate-Technology/EDI`.
2. Leave the detected settings (Framework: Vite, build `npm run build`, output `dist`) and **Deploy**.

Every push to `master` then redeploys production, and other branches/PRs get preview URLs.
Requires Node ≥ 22.12 (Vercel's default Node 22/24 is fine). Without the Firebase variables
below, data lives only in each visitor's browser (`localStorage`) and the login button is disabled.

## Accounts & sync (Firebase, optional)

1. Create a project at [console.firebase.google.com](https://console.firebase.google.com) (the free
   Spark plan is enough) and add a **Web app** to it; note its config values.
2. **Build → Authentication → Sign-in method:** enable **Google**. Under **Settings → Authorized
   domains**, add your Vercel domain(s) (`localhost` is there by default).
3. **Build → Firestore Database:** create a database (production mode), then paste
   `firestore.rules` into its **Rules** tab and publish. Each user can only read and write
   `users/{their uid}/projects/*`.
4. Put the web app's config into `.env.local` (git-ignored) and into Vercel's environment
   variables, then redeploy:

   ```
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=<project-id>.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=<project-id>
   VITE_FIREBASE_APP_ID=...
   ```

   These values are public by design (they identify the project); the rules are what protect the data.

Each project is one Firestore document. On first login, the projects on this device are merged into
the account (an unused blank project is dropped); afterwards, whichever copy of a project was edited
most recently wins. Edits push after a short pause and other devices pick them up when their tab
regains focus. Signing out keeps the local copies.

## Tax data

`src/tax/tax-data.json` holds the 2026 brackets, compiled on 2026-11-05 from:

- **Canada federal & provinces/territories (except QC):** CRA *T4127 Payroll Deductions Formulas*,
  Jan 1 and Jul 1 2026 editions (annual, non-prorated values).
- **Quebec:** Revenu Québec *Income tax rates* (brackets). The 2026 basic personal amount is
  derived from the 2025 amount and the 2026 indexation rate, and is marked unverified.
- **U.S. federal:** IRS IR-2025-103 (tax year 2026).
- **U.S. states:** Tax Foundation, *State Individual Income Tax Rates and Brackets, as of January 1, 2026*.

Assumptions: single filer, employment income, basic/standard credits and deductions only; Ontario
surtax, Health Premium and low-income reduction, BC tax reduction and the Quebec abatement are
included; payroll contributions (CPP/EI, FICA) and local taxes are not.

**Quarterly re-check.** `.github/workflows/tax-source-check.yml` runs
`scripts/check-tax-sources.mjs` on Jan 1, Apr 1, Jul 1 and Oct 1 (or manually from the Actions
tab). It confirms every shipped threshold still appears in the official sources, watches for a
newer edition / tax year, and commits the result to `public/tax-status.json`, which redeploys the
site. The app shows a small dismissible warning if that check failed, if it hasn't run for over
100 days, or once the calendar year passes the data year. The script does not rewrite the brackets
itself: when it flags a problem, update `tax-data.json` and the `expect` lists, then re-run it.
Revenu Québec refuses automated requests, so Quebec is re-checked by hand.

## Credits

Flag images in `public/flags/` are rasterised from Wikimedia Commons SVGs (mostly public domain).

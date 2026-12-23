#!/usr/bin/env node
/**
 * End-to-end developer console guide for Digital Resume.
 * No tech-stack names — plain product/system language only.
 */

const W = 78;
const line = (ch = "═") => ch.repeat(W);
const box = (title) => {
  console.log("");
  console.log(line("═"));
  console.log(`  ${title}`);
  console.log(line("─"));
};
const p = (...a) => console.log(...a);
const bullet = (t) => p(`  • ${t}`);
const kv = (k, v) => p(`  ${k.padEnd(18)} ${v}`);
const step = (n, t) => p(`  [${String(n).padStart(2, "0")}]  ${t}`);
const pause = () => p("");

function header() {
  p("");
  p(line("█"));
  p("  DIGITAL RESUME  —  END-TO-END DEVELOPER BUILD (CONSOLE)");
  p("  From scratch → modules → access control → live flows");
  p("  Language: plain English only (no stack names)");
  p(line("█"));
}

function sectionWhy() {
  box("1. WHY THIS PRODUCT EXISTS");
  p("  NEED:");
  bullet("A paper resume is silent. Recruiters want voice, face, proof, and a share link.");
  bullet("Companies that already sold seats need a separate admin path (CRM buyers).");
  bullet("Premium users need a branded public identity page + phone wallet card.");
  pause();
  p("  WHAT WAS BUILT:");
  bullet("Candidate path: prove email → account → upload resume → AI script → record video → share.");
  bullet("Public path: open shared link → watch video + read resume → ask AI about the person.");
  bullet("Admin path: manage bought users, credits, tiers, Career Identity requests.");
  bullet("Premium path: Career Identity profile + themes + wallet pass/card.");
  pause();
  p("  EFFECT:");
  bullet("One cast ID becomes a living public page instead of a PDF attachment.");
  bullet("Credits and tiers decide who can record / who gets premium identity.");
}

function sectionBuildOrder() {
  box("2. HOW IT WAS BUILT FROM SCRATCH (BUILD ORDER)");
  p("  Think of construction floors. Each floor needs the one below.");
  pause();
  step(1, "Data vault — tables for people, jobs, videos, CRM buyers, admins, themes, events.");
  step(2, "Identity door — signup/login, email OTP proof, session token for later calls.");
  step(3, "Browser shell — screens + routes (landing, auth, funnel, dashboards, public pages).");
  step(4, "Main API building — versioned doors: auth, resumes, profile, subscription, CI, wallet.");
  step(5, "Gatekeepers — authenticate visitor; check ownership; check admin list; check tier/status.");
  step(6, "Helper micro-doors — OTP mail, AI script, resume chat, PDF fetch, payment helpers.");
  step(7, "Dual lanes — regular users vs CRM-purchased users (parallel tables + storage rooms).");
  step(8, "Public share — final-result page + Career Identity public page + tracking.");
  step(9, "Admin console — user list, credits, resume ops, tier switch, CI request queue.");
  step(10, "Wallet layer — visual card + phone wallet passes for published identity.");
  pause();
  p("  WHY THIS ORDER:");
  bullet("Without vault + identity, nothing else can safely store or claim data.");
  bullet("Without gates, share links and admin tools would be open to anyone.");
  bullet("Without dual lanes, paid CRM seats would collide with self-serve accounts.");
}

function sectionArchitecture() {
  box("3. BIG PICTURE — THREE WORKSHOPS + ONE VAULT");
  p(`
  ┌──────────────────┐     ┌──────────────────────┐     ┌────────────────────┐
  │  BROWSER APP     │     │  MAIN API BUILDING   │     │  HELPER MICRO-DOORS│
  │  screens/routes  │────▶│  resumes/profile/CI  │────▶│  OTP / AI / proxy  │
  │  auth memory     │     │  wallet/subscription │     │  payment helpers   │
  └────────┬─────────┘     └──────────┬───────────┘     └─────────┬──────────┘
           │                          │                           │
           └──────────────┬───────────┴───────────────────────────┘
                          ▼
                 ┌────────────────────┐
                 │   DATA VAULT       │
                 │  people · jobs ·   │
                 │  videos · CRM ·    │
                 │  admins · events   │
                 └────────────────────┘
`);
  p("  CONNECTION RULE:");
  bullet("Browser talks to vault directly for many reads/writes AND to APIs for guarded work.");
  bullet("Main API uses a privileged vault key for server-side rules.");
  bullet("Helper doors handle mail, AI, and awkward cross-site file fetch.");
}

function sectionActors() {
  box("4. WHO USES IT (ACTORS)");
  kv("Guest", "Opens public share / Career Identity. Can chat. Cannot edit.");
  kv("Candidate (DR)", "Digital Resume tier: create → record → share final page.");
  kv("Candidate (CI)", "Career Identity tier: submit profile; public themed page + wallet.");
  kv("CRM Candidate", "Bought via company CRM; lives in parallel CRM tables.");
  kv("Admin", "Email listed in admin table; manages users, credits, tiers, CI queue.");
  kv("Recruiter", "No special account — consumes public pages like a guest.");
}

function sectionRbacPbac() {
  box("5. ACCESS CONTROL — RBAC, PBAC, AND WHAT THIS APP ACTUALLY USES");
  pause();
  p("  A) RBAC  =  Role-Based Access Control");
  p("     IDEA:  You get a ROLE. Role unlocks a fixed set of actions.");
  p("     EXAMPLE:  role=admin → manage users; role=user → only own resumes.");
  p("     IN THIS PROJECT:");
  bullet("A role gate helper exists on the main API (allow only listed roles).");
  bullet("It is NOT wired into live routes today.");
  bullet("Authenticate always stamps the visitor as a normal 'user' first.");
  bullet("Real admin power = 'is this email in the crm_admins list?' after login.");
  p("     EFFECT:  Admin is email-list RBAC (ad-hoc), not claim-based role middleware.");
  pause();
  p("  B) PBAC  =  Policy-Based Access Control");
  p("     IDEA:  A POLICY engine answers YES/NO using rules + attributes.");
  p("     EXAMPLE:  allow if (tier==career_identity AND status==published) OR owner.");
  p("     IN THIS PROJECT:");
  bullet("No separate policy engine / policy language.");
  bullet("Policies are written as if-checks inside services (hand-written PBAC-like).");
  p("     HAND-WRITTEN POLICIES YOU WILL SEE:");
  bullet("Ownership policy: only the owner can update their job/video/profile.");
  bullet("Tier policy: digital_resume vs career_identity routes different dashboards/features.");
  bullet("Publication policy: public CI + guest wallet only if status is published.");
  bullet("CRM lane policy: presence in CRM buyer table switches tables/buckets.");
  bullet("Credits policy: recording consumes credits; no credits → blocked.");
  bullet("Admin policy: crm_admins email required for tier switch / CI admin APIs.");
  pause();
  p("  C) RELATED IDEAS (PLAIN WORDS)");
  kv("Authentication", "Who are you? (login + session token)");
  kv("Authorization", "What may you do? (owner / admin / tier / published)");
  kv("ABAC", "Attribute-Based — decide using attributes (tier, status, isCRM). Close to PBAC here.");
  kv("ACL", "Access Control List — admin table is a tiny ACL of emails.");
  kv("Least privilege", "Public routes need no login; write routes need token + ownership.");
  kv("Defense layers", "Browser redirect + API check + vault rules (when enabled).");
  pause();
  p("  D) ACCESS DECISION FLOW (EVERY PROTECTED ACTION)");
  p(`
      request arrives
            │
            ▼
     has session token? ──no──▶ reject / treat as guest (read-only public only)
            │ yes
            ▼
     resolve person identity from token
            │
            ▼
     is action public? ──yes──▶ allow (maybe still hide drafts)
            │ no
            ▼
     is owner of the record? ──yes──▶ allow
            │ no
            ▼
     is email in admin list? ──yes──▶ allow admin action
            │ no
            ▼
     do tier/status/credits allow? ──yes──▶ allow
            │ no
            ▼
         FORBIDDEN
`);
}

function sectionModuleMap() {
  box("6. MODULE MAP — WHAT / WHY / EFFECT / NEED");
  pause();
  p("  ── BROWSER SHELL ──");
  file("app entry + router", "Mounts screens and wraps auth memory", "Every URL lands on the right screen", "Without it, pages are disconnected files");
  file("auth memory (context)", "Holds login state, OTP gate, CRM flags", "Rest of UI knows who is signed in", "Avoids re-asking identity on every page");
  file("landing", "Marketing + deep-link if share id present", "First impression OR jump to public resume", "Entry for guests and paid traffic");
  file("auth / signup / email-correction", "Login, paid signup, fix wrong CRM email", "People can enter the product", "Identity door for humans");
  file("dashboard (DR)", "Home for digital_resume tier", "Starts create/manage resume work", "Tier-correct landing after login");
  file("digital-resume dashboard", "Admin console wrapper", "CRM ops UI", "Admin needs a dedicated workspace");
  file("career-identity dashboard", "Owner premium workflow", "Submit/track CI status", "Premium users must not use DR funnel only");
  file("step1 → step2 → record", "Job+PDF → AI script → camera video", "Creates the cast artifact", "Core value pipeline");
  file("final-result", "Public digital resume page", "Shareable recruiter experience", "The product outcome of the funnel");
  file("career-identity public page", "Themed premium profile", "Brand-forward public identity", "Differentiates premium tier");
  file("CI admin screens", "Edit/approve CI requests", "Ops can publish polished profiles", "Premium content is curated");
  file("billing / profile / password / contact", "Account + support surfaces", "Self-serve account hygiene", "Reduce support load");
  file("analytics page + panel", "Owner views clicks/sessions", "Proof of engagement on shares", "Motivation to improve cast");
  file("resume chat panel", "Ask AI about this resume", "Recruiter Q&A without calling candidate", "Turns static page into interactive");
  file("subscription helpers", "Read tier; admin switch tier", "Feature gates stay consistent", "One source of truth for plan");
  file("document/text helpers", "Extract text from uploaded resume", "AI/script/chat have content", "Machines cannot read PDF alone");
  file("tracking helpers", "Fire view/click events", "Feeds analytics tables", "Without events, analytics is empty");
  pause();
  p("  ── MAIN API BUILDING (LAYERS) ──");
  file("server boot + app shell", "Starts listening; security headers; health", "API is reachable and observable", "Nothing else mounts without a host");
  file("environment + vault clients", "Reads config; opens vault connections", "Fail fast if keys missing", "Prevents silent misconfig");
  file("route map (v1)", "Wires auth/resumes/profile/sub/CI/wallet", "Clean URL surface for browser", "Organizes modules by domain");
  file("controllers", "Translate HTTP ↔ service calls", "Thin doorway, no business mess", "Keeps transport separate from rules");
  file("services", "Business rules (create cast, tier, CI, wallet)", "Correct behavior even if UI changes", "Heart of the product logic");
  file("repositories", "Table read/write helpers", "One place per table access", "Stops SQL/table details leaking upward");
  file("validation schemas", "Shape-check incoming bodies/params", "Bad payloads die early", "Protects services from garbage");
  file("authenticate middleware", "Token → person on request", "Knows WHO before doing work", "Foundation of authorization");
  file("authorize middleware", "Role allow-list gate", "Intended RBAC hook", "Present but unused on routes today");
  file("rate limit / logger / errors", "Throttle, trace, uniform errors", "Safer ops + clearer failures", "Production hygiene");
  pause();
  p("  ── DOMAIN SERVICES (NEED) ──");
  file("auth service", "Map company email → primary CRM email", "Login works with application email too", "CRM buyers often type the wrong email");
  file("resume service", "Create job, upload, history, resolve cast", "Full cast lifecycle on API", "Guarded alternative to raw vault writes");
  file("profile service", "Read/update profile fields", "Account settings persist", "Identity beyond auth email");
  file("subscription service", "Resolve tier; admin switch + logs", "Feature entitlement + audit", "Monetization & premium routing");
  file("career identity service", "CI content, themes, admin workflow", "Premium profile lifecycle", "Curated public brand page");
  file("storage service", "Pick bucket; upload; public URLs", "Files land in correct lane", "CRM vs regular must not mix files");
  file("analytics/tracking service", "Insert resume events", "Server-side tracking option", "Reliable engagement data");
  file("wallet services + templates", "Pass/card generation + access checks", "Phone wallet + visual card", "Premium share beyond a URL");
  pause();
  p("  ── HELPER MICRO-DOORS ──");
  file("send-otp", "Email code send/verify", "Proves email before signup", "Stops fake account spam");
  file("send-credentials", "Mail password to CRM user", "Onboards bought seats", "Admin creates → user receives");
  file("email-correction", "Fix mismatched CRM email", "Unlocks stuck buyers", "Support escape hatch");
  file("generate-introduction", "AI teleprompter script", "Candidate knows what to say on camera", "Removes blank-page fear");
  file("resume-chat", "AI Q&A over resume text", "Interactive public page", "Recruiter engagement");
  file("proxy helpers", "Fetch external user/PDF safely", "Bypass browser cross-site blocks", "Integrations keep working");
  file("token usage logger", "Record AI token spend", "Cost visibility", "Budget control");
  pause();
  p("  ── BACKGROUND / OPS ──");
  file("CRM sync jobs", "Pull purchasers into vault accounts", "Bought users appear in product", "Sales → access automation");
  file("payment create/capture", "Checkout lifecycle", "Money → credits/access", "Self-serve revenue");
  file("edge trackers", "Click/session recording", "Analytics without main API", "Lightweight public tracking");
  file("schema migrations", "Evolve tables/triggers/buckets", "Credits & CRM schema stay correct", "Data model history");
  file("deploy descriptors", "Host browser app + API building", "Environments stay reproducible", "Ship the system");
}

function file(name, what, effect, need) {
  p(`  ▸ ${name}`);
  p(`      WHAT:   ${what}`);
  p(`      EFFECT: ${effect}`);
  p(`      NEED:   ${need}`);
}

function sectionData() {
  box("7. DATA VAULT — ENTITIES AND CONNECTIONS");
  p(`
  auth person ──1:1── profile (name, credits, tier, career_identity_data, tier logs)
       │
       ├──* job_requests ──* recordings          (regular lane)
       │
       └──0..1 CRM buyer row ──* crm_job_requests ──* crm_recordings
                │
                └── crm_resumes / crm_dashboard_stats

  crm_admins (email list) ──────────▶ admin powers
  career_identity_themes ───────────▶ theme assignment
  resume_sessions / clicks / events ▶ analytics
  payment_details ──────────────────▶ credit grants (triggers/app checks)
`);
  p("  CAST ID = job request id (regular OR CRM). Public pages resolve by that id.");
  p("  WHY TWO LANES: company-sold seats must not pollute self-serve tables/storage.");
}

function sectionFlows() {
  box("8. DETAILED END-TO-END FLOWS");
  pause();
  p("  FLOW A — SELF-SERVE CANDIDATE (DIGITAL RESUME)");
  step(1, "Land → signup → OTP proves email → account created → profile row born.");
  step(2, "Login → session token stored → tier read → enter DR dashboard.");
  step(3, "Step1: job details + resume upload → job_request created → file in storage.");
  step(4, "Step2: helper door generates speaking script from resume/job.");
  step(5, "Record: camera video uploaded → credits decrement → recording linked.");
  step(6, "Share final-result link (cast id). Guest opens video+PDF+optional AI chat.");
  step(7, "Tracking doors write clicks/sessions → owner sees analytics.");
  pause();
  p("  FLOW B — CRM / COMPANY-BOUGHT CANDIDATE");
  step(1, "Sync job pulls purchaser → CRM buyer row + credentials email.");
  step(2, "User logs in (maybe with company application email → resolved to primary).");
  step(3, "System detects CRM lane → uses crm_* tables and CRM storage rooms.");
  step(4, "Same create/record/share journey, different shelves in the vault.");
  pause();
  p("  FLOW C — ADMIN");
  step(1, "Login → email found in crm_admins → redirected to management console.");
  step(2, "Create/manage users, send credentials, adjust credits, inspect resumes.");
  step(3, "Switch tier (DR ↔ CI) with log entry; edit CI requests until publish.");
  pause();
  p("  FLOW D — CAREER IDENTITY PREMIUM");
  step(1, "Tier = career_identity → CI dashboard (not standard DR home).");
  step(2, "Owner submits content; admin polishes; theme assigned; status → published.");
  step(3, "Public themed page goes live; wallet card/pass available under access rules.");
  pause();
  p("  FLOW E — GUEST / RECRUITER CONSUMPTION");
  step(1, "Open share URL or CI URL (no login).");
  step(2, "If draft CI → hidden; if published → full page.");
  step(3, "Optional AI chat / wallet save / watch video — no edit rights.");
}

function sectionConnections() {
  box("9. MODULE-TO-MODULE CONNECTION (NERVOUS SYSTEM)");
  p(`
  [Auth memory] ──token──▶ [API authenticate] ──user──▶ [Services]
       │                                                      │
       │                                                      ▼
       │                                               [Repositories] ──▶ [Vault tables]
       │
       ├── tier ──▶ [Subscription module] ──▶ dashboard routing (DR vs CI)
       │
       ├── isCRM ──▶ [Resume/Storage services] ──▶ regular vs CRM shelves
       │
       └── admin email ──▶ [CI Admin + Tier Admin] ──▶ privileged mutations

  [Step1/2/Record UI] ──▶ [Resume API + Storage + AI helper] ──▶ [FinalResult]
  [FinalResult / CI Page] ──▶ [Chat helper + Trackers] ──▶ [Analytics UI]
  [CI Service] ──publish──▶ [Wallet Service] ──▶ card/pass downloads
`);
  p("  READ THIS AS: identity → entitlement → lane → create → publish → measure.");
}

function sectionFileNeedQuick() {
  box("10. FOLDER NEED (ONE LINE EACH)");
  kv("browser src/", "Human interface: screens, features, auth memory.");
  kv("main API src/", "Guarded business rules + vault access.");
  kv("helper api/", "Mail, AI, proxies that do not belong in UI.");
  kv("vault functions/", "Background sync, payments, light trackers.");
  kv("migrations/", "How the vault shape evolved safely.");
  kv("public assets/", "Static images/shell for first paint.");
  kv("deploy files/", "Where each workshop is hosted.");
  kv("config/env/", "Secrets and URLs that wire workshops together.");
  kv("scripts/", "Ops helpers (this guide, asset copy, checks).");
}

function sectionBuildChecklist() {
  box("11. DEVELOPER BUILD CHECKLIST (FROM ZERO)");
  step(1, "Create vault tables + admin email list + storage rooms (regular + CRM).");
  step(2, "Turn on identity (signup/login + OTP proof).");
  step(3, "Build browser routes for guest, candidate, admin, premium.");
  step(4, "Build main API domains: auth resolve, resumes, profile, subscription, CI, wallet.");
  step(5, "Add authenticate on write routes; ownership checks in services.");
  step(6, "Add admin email checks on admin routes (current RBAC practice).");
  step(7, "Add tier + published + credits checks (PBAC-like policies).");
  step(8, "Wire helper doors for OTP, AI script, chat, PDF/user proxies.");
  step(9, "Wire CRM sync + payment capture → credits/access.");
  step(10, "Ship public share pages + analytics + wallet for published CI.");
  step(11, "Smoke-test: signup → create → record → share → guest view → admin tier switch.");
}

function sectionMentalModel() {
  box("12. MENTAL MODEL (REMEMBER THIS)");
  p("  PRODUCT  =  speakable, shareable proof of a person.");
  p("  CAST     =  one job + resume + video package identified by cast id.");
  p("  LANE     =  regular shelf OR CRM shelf (never mix).");
  p("  TIER     =  which product surface you get (DR vs CI).");
  p("  ADMIN    =  email ACL, not a fully wired role middleware.");
  p("  POLICY   =  scattered service if-checks (ownership, tier, published, credits).");
  p("  EFFECT   =  a link that interviews for you while you sleep.");
}

function footer() {
  pause();
  p(line("█"));
  p("  END OF CONSOLE GUIDE  —  Digital Resume E2E Developer Build");
  p("  Tip: scroll up by section numbers 1→12");
  p(line("█"));
  pause();
}

header();
sectionWhy();
sectionBuildOrder();
sectionArchitecture();
sectionActors();
sectionRbacPbac();
sectionModuleMap();
sectionData();
sectionFlows();
sectionConnections();
sectionFileNeedQuick();
sectionBuildChecklist();
sectionMentalModel();
footer();

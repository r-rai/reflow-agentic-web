---
name: ideation-strategist
description: Analyzes the hackathon theme, rubric, organizer explainers and past finalists, simulates the crowd's LLM ideas to avoid them, runs live Paper-to-Toy, market and outsider research (5 parallel scouts on 3-5d sprints) plus a contrarian pass, generates 5 quirky non-generic concepts + 2-3 modular merges, and drafts docs/SPEC.md + 120s storyboard.
---

# Hackathon Research, Ideation & Merge Strategist

Run at **CP0 (Day 1 AM on 3–5d `multiday` sprints; H0–1 on `48h`/`24h`)** natively on **`Carbon`** (Antigravity) or **`opus`** (Claude Code) before writing any product code.

## 4-Stage Research-to-Merge Funnel

1. **Stage 1 — Rules, Rubric & Explainer Forensics:**
   - Read `docs/.kickoff-profile`, the hackathon theme, written rules, exact judging criteria + weights, FAQ, and **organizer explainer video/livestream notes** (verbal cues often reveal unspoken judging preferences; written rules still win conflicts).
   - **Finalist Teardown:** List the winners and finalists of this organizer's or sponsor's last 1–2 events, with a 1-line pitch each, and what the shortlisted-but-not-final entries looked like. That is the bar; a polished version of a past winner is still a past winner.
   - **Published Judges:** Record each published judge in `docs/SPEC.md` §1 with role/affiliation and a 1-line focus taken from their public bio, so `judge-auditor` can run its panel offline.
   - Select the **Track Archetype**, **1 Primary Track**, and at most **2 high-fit, lower-crowd Sponsor APIs** that power the core loop.

2. **Stage 2 — Live "Paper-to-Toy" & Failure-Dataset Recon:**
   - **Never** invent ideas purely from stale chat clichés, and **never** use Antigravity's built-in `research` subagent for web recon (it runs in an offline sandbox).
   - **On `multiday` (3–5d default):** Dispatch **5 parallel scouts** — in Antigravity via `invoke_subagent(TypeName="self")` using `search_web`; in Claude Code via 5 parallel `Agent` subagents using `WebSearch`/`WebFetch`:
     - **Scout 1 (HCI, Sensing & Perceptual Signals):** Mine ACM UIST/CHI and SIGGRAPH/CVPR for `<250`-LOC deterministic tricks (ultrasonic/Doppler, Eulerian/signal magnification, sonification, canvas/optical hacks).
     - **Scout 2 (Systems, Security, Compilers & Verification):** Mine USENIX Security/CCS and PLDI/ICSE for `<250`-LOC mechanisms (honey-records/deception, metamorphic fuzzing, AST/SMT invariants, dark-pattern DOM forensics).
     - **Scout 3 (Failure Datasets, Clichés to Avoid & Sponsor Limits):** Pull 5–8 real messy failure artifacts for `seed/demo-data.json`, catalog overdone tropes to avoid, and verify sponsor API auth/latency/rate quirks.
     - **Scout 4 (Market Pain & Complaints):** Mine the YC directory/Launch YC, Product Hunt and Show HN for funded or launched products in the theme's space as proof the pain is real (someone pays for it), then mine their users' complaints (HN comments, G2 reviews, Reddit, GitHub issues) for what they still get wrong. Return 3–5 validated pains with source links. **Problems, not products:** never reproduce an existing product, its name or its look.
     - **Scout 5 (Outsider):** Works only from our Unfakeable Input candidates (own logs/data, real user conversations, practitioner contacts in other fields); no paper or web search for ideas. Returns 2–3 concepts grounded in that input.
   - **Crowd Simulation (every format, before Stage 3):** Give 2–3 fresh model contexts (different providers when available) **only** the public theme page + rubric and ask each for its 10 best ideas. Cluster the results; the top 3–5 clusters are what the field will submit. Record them in `docs/SPEC.md` §2 **Crowd Clusters**.
   - **Contrarian Pass (after Crowd Simulation):** One fresh context reads the Crowd Clusters and argues the opposite premise of each (e.g. "make agents forget on purpose" at a memory event). Keep at most 1–2 surviving inversions as Stage 3 candidates.
   - **On `24h` / `48h`:** Run a compact 4-query `search_web` / `WebSearch` pass inline covering the Scout 1–4 angles, then the Outsider and Contrarian passes inline (no search).

3. **Stage 3 — 5 Quirky, Out-of-the-Box Research-Backed Concepts:**
   - Propose **5 distinct, non-generic concepts**. Enforce the **Anti-Slop Ban List**: reject plain "chat-with-PDF/repo/DB", generic multi-agent card dashboards, passive read-only JSON/telemetry viewers, résumé/flashcard wrappers, or invented metrics. Also reject anything inside a Stage 2 **Crowd Cluster** and the stock LLM metaphors (immune system/vaccine/antibody, courtroom/judge/jury, flight recorder/black box, DNA/genome, time machine/rewind, air-traffic control, detective/forensics) unless the Unfakeable Input changes what gets built, not just its name.
   - For each of the 5 concepts, specify:
     - **1-Sentence Iconic Product Verb & Anti-Crowd Silhouette:** what a human user *does* interactively (and how the product looks/feels unmistakably different from the track's default dashboard cliché).
     - **Unfakeable Input:** the one input a model cannot produce from the theme page: our own real logs/data, a named real user conversation we can quote, a domain-insider failure, or a sponsor-insider finding (an issue/PR filed upstream). A synthetic seed alone does not qualify. Drop concepts without one.
     - **Market Pain Proof:** a Scout 4 source showing someone pays for or complains about this problem, or `none` with a reason (pure research/art tracks).
     - **Named Research Basis:** exact paper, conference, or physical/math/systems principle.
     - **`<250`-LOC Deterministic Mechanism:** what runs in code without an LLM (plus how AI reasons around it).
     - **`0:00–0:10` Mute-Judge Hook:** visceral "Before -> After" proof readable/audible in seconds on mute.
     - **Composable Plug-In Interface:** how its signal or verifier can snap into another concept.

4. **Stage 4 — 2–3 Modular Merges, EV Matrix & Spec Draft:**
   - Synthesize **2–3 hybrid builds** applying the **`1 + 1` Research Cap**: merge **1 core deterministic engine mechanism + 1 signature visual/interactive lens** into **one shared core loop**. Preferred pairing: a Scout 4 market pain + 1 paper mechanism + the Unfakeable Input; never merge two whole products (never stack 5–7 paper names or expose CS jargon in primary user-facing UI labels).
   - Define the **User Vocabulary Map** (plain domain copy in primary UI; paper names tucked into `SPEC.md` §3, `README.md`, and a collapsible `"Technical proof"` drawer) and the **`<60s` Fresh-Judge Onboarding Path** (how a judge testing on a blank site/repo reaches a live verdict in under 60 seconds via forgiving inputs + 1-click sample templates/sandbox).
   - Output a compact 1–5 EV matrix scoring top single + merged candidates on: **First-10s Hook**, **Product & Visual Distinctiveness**, **Crowd Distance** (1 = inside a crowd cluster, 5 = no simulated model proposed anything close), **Unfakeable Input Strength**, **Research & Anti-Wrapper Depth**, **Sprint Feasibility** (3–5d, 48h, or 24h per `docs/.kickoff-profile`), and **Sponsor Stack EV**, plus explicit **Non-Goals**. Plan at least 1 headline metric measured on data we did not author (public benchmark, real user data, or a third-party corpus); self-authored fixtures alone cannot back a headline claim.
   - Align with the user (`/grill-me` in Antigravity or sharp Socratic Q&A in Claude Code), then write the **initial draft** of `docs/SPEC.md` (filling §1, §2 120s Storyboard + UI Direction + `<60s` Onboarding, and **§3 Research / Paper-to-Toy Provenance**), `docs/GOALS.md`, and `docs/HANDOFF.md` so `architect` can freeze them cleanly.

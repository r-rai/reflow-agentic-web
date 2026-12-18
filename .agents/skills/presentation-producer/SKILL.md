---
name: presentation-producer
description: Two-phase story-first producer: locks a zoomed, 3-number-max 120s demo script at CP3 Freeze and produces a 1-claim-1-visual <=30-word/slide deck PDF (<=5 MB), story-led Devpost copy, and final README at CP4.
---

# Presentation, Pitch & Submission Producer

Run in **two focused passes** so video recording and deck export never wait until the final hour:
- **Pass 1 — CP3 Feature Freeze (Day 3/4 on 3–5d sprints; T-12h on 48h; H18 on 24h):** Lock `docs/DEMO-SCRIPT.md` immediately so the team records **Take-1 Backup Video** and verifies timing before final polish.
- **Pass 2 — CP4 Post-Audit Finalize (Day 4/5 on 3–5d sprints; T-4h to T-2h):** After `judge-auditor` P0s are resolved, finalize the deck PDF, optional `docs/DEVPOST-SUBMISSION.md`, `README.md`, and Take-2 video if needed.
- **Native Execution:** Antigravity uses `image-generator` for custom banners/diagrams and browser/Slides export; Claude Code drafts/verifies script word counts, metrics parity, and Devpost copy in `.claude/worktrees/*`.

## Steps
1. Read `docs/SPEC.md` (including §1 rubric weights, §2 storyboard + UI direction, and **§3 Research / Paper-to-Toy Provenance**), `docs/GOALS.md`, `docs/.kickoff-profile`, `README.md`, and `docs/HANDOFF.md`.
2. Reset demo state cleanly to `seed/demo-data.json` (or verified artifact outputs).
3. **Pass 1 (`docs/DEMO-SCRIPT.md` — Story-First 120s Core + Zoomed Framing + Max 3 Spoken Numbers):**
   - Include a spoken word-count & pacing check (`<= ~260` words for the 120s core at ~130 wpm; keep total video well under event limit).
   - **Zoom & Readability Rule:** Specify `1.5x–2x` zoomed crops / `>=16pt` terminal & UI framing on active panels, diffs, and interactive controls—never hold on full-screen `1440x900` dense tables where text shrinks to unreadable specks on a judge's laptop.
   - **Max 3 Spoken Numbers:** Limit the 120s voiceover to **at most 3 memorable headline numbers** (e.g., `"$12M vs $7.8M"`, `"5/5 scenarios"`, `"<1 ms, $0 LLM"`). Leave exhaustive tables and pass counts to `README.md`.
   - **Audio & Captions:** Specify crisp spoken voiceover plus burned-in or uploaded captions (never a silent screencast unless rules require mute).
   - **Beat Map:**
     - `0:00–0:12`: Concrete **human disaster/pain hook** live on screen via `Demo Mode` or live host app (zero title slides, zero login walls).
     - `0:12–0:50`: Live happy path + hands-on interactive control ("Before -> After" proof + live flip).
     - `0:50–1:25`: 10-second bespoke visual architecture flash naming **§3 Research / Paper-to-Toy Provenance** in plain cause-and-effect terms + live workflow/agent proof.
     - `1:25–1:45`: Edge-case resilience / `--check` verification (visibly label `"Recorded Run"` if showing a pre-recorded fallback).
     - `1:45–2:00`: Memorable human impact, `<60s` install/quickstart callout, and closing punchline.
4. **Pass 2 — Executive Visual Deck (`<= 5 MB`) & Story-Led Devpost Copy:**
   - **1-Claim-1-Visual Slide Budget (`docs/PITCH-DECK-OUTLINE.md` -> PDF `<= 5 MB`):**
     - Give every slide an **assertion headline** (never bare `"Architecture"` or `"Features"`), **1 bespoke visual or zoomed proof** (`image-generator` / crisp diagram), **`<= 30` body words per slide**, and **zero 4+ column raw markdown table dumps**.
     - **Confidence + Honest Disclosures:** Every number must match committed `--check` artifacts, while failed-run post-mortems and manual-fix logs live in `docs/DISCLOSURES.md` / `docs/MANUAL-FIXES.md` (or a backup appendix slide)—never put defensive caveats on headline pitch slides.
   - **Devpost Copy (`docs/DEVPOST-SUBMISSION.md`, when `docs/SPEC.md` §1 uses it):** Lead with deliverable links on line 1, a 2-sentence human story + crisp Before/After contrast, and scannable 2–3 sentence blocks mapped to every exact judging criterion from `docs/SPEC.md` §1—with **zero internal kit jargon** (`CP2`, `Worker 1`, `Tier A`).
5. Finalize `README.md` (ensuring `## How It Works` states the **Research & anti-wrapper technical depth** with exact file paths, optionally adding a crisp banner via `image-generator`) and run `bash ./scripts/cleanup-for-submit.sh` + `VERIFY_SUBMIT=1 bash ./scripts/verify.sh` (`0` errors, zero leftover `[bracket]` tokens, missing images, or unbacked `## Verified Metrics` rows).

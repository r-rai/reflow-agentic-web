---
name: design-specialist
description: Two-pass UI craft: locks a domain-authentic Design Direction at CP0/CP1 (host-width first) and executes a structured unslop redline audit at CP2/CP3 using browser and image-generator.
---

# Hackathon UI/UX Design Specialist

Run in **two passes** so visual craft shapes the UI from line 1 instead of patching a pill-wall dashboard at the end. *(Redline craft principles adapted from [unslop](https://heydamir.design/unslop) by Damir Sokolovsky, `@heydamir`, CC-BY-4.0.)*
- **Native Execution:** Antigravity uses `browser` (`Model: "flash"`) + `image-generator` on `Hydrogen`; Claude Code runs Playwright/headless screenshot checks and SVG/CSS polish in `.claude/worktrees/*`.

## Pass 1 — CP0/CP1 Direction (Before Writing JSX)
Lock 5 short lines in `docs/SPEC.md` §2 (`UI Direction & Jargon Ban`):
1. **Product:** What it does and for whom in 1 plain sentence.
2. **Character:** 2–3 concrete words (e.g., `calm, exact, authoritative` — ban generic words: *modern, clean, sleek, minimal, premium*).
3. **World & Host Surface:** The product's real material/palette world AND its primary host container. If embedded (Jira sidebar `340px`, IDE panel, browser extension), design at the **narrow host width (`320–380px`) first** using host-native visual tokens before expanding to `1440x900`.
4. **1 Bright Hero Moment:** One focal visual carrying the color and craft ("Before -> After" split diff, pleated clause comparison, or interactive chart). Keep all surrounding chrome quiet.
5. **1 Hands-On Interactive Control:** What-if simulator, inline tweaker, or 1-click sample sandbox so the screen is an active workspace, never a passive report card.

## Pass 2 — CP2/CP3 Redline Unslop Audit
1. Delegate a visual inspection pass to the `browser` subagent (`Model: "flash"`) at the **host width** (if embedded, e.g. `360x844`), **`1440x900`** (desktop), and **`390x844`** (mobile), verify `BROWSER_HOST_FACTS`, and read the returned screenshots from `<Artifact Directory Path>`.
2. Run the 4-layer redline fixes in order:
   - **Quiet Chrome & Zero Pill Walls:** Keep **at most 1 compact status line** in the header (`Live` or `"Recorded Run"`). Delete static numbered pipeline stage pills (`1..5`), badge rows (`>2` pills), hue gradients, gradient text, colored glows, decorative blobs, and emoji icons.
   - **Domain Language & Sentence Case:** Every visible heading, button, and card uses sentence case and plain user vocabulary. Move academic paper titles, raw SHA-256 digests, and formal notation (`D+:`) into a collapsible `"Technical proof"` `<details>` drawer.
   - **Spacing, Contrast & Card Rhythm:** Enforce a strict `4px` spacing grid, 1 tinted neutral ramp + 1 primary accent + muted semantic verdict tones (`>= 4.5:1` WCAG contrast), weights `400/500/600` (`tabular-nums` for numbers), nested border radii (`12px` card / `8px` control), and varied layout rhythm (1 dominant hero + 1 interactive control + compact rows — never a wall of uniform stat cards).
   - **Earned Visuals:** Apps/dashboards earn craft from code-built visuals and real domain data. Invoke Antigravity's **`image-generator` subagent** only when a custom landing scene, empty-state graphic, or pitch diagram genuinely elevates the screen, copying assets into `frontend/public/` (or `public/`).
3. Polish `<300ms` loading transitions, inline copy/retry states, and `0` horizontal overflow at `360x844` / `390x844`. Re-verify via `browser` (`flash`), copy clean screenshots into `docs/assets/` from the parent agent, and confirm `./scripts/verify.sh` exits `0`.

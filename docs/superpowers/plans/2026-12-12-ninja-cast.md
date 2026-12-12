# Ninja Cast Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Re-dress the 3 characters as original human ninjas (2 women, 1 man) with new two-colour palettes and visible faces.
**Architecture:** Only `src/game/characters.ts` colour values and the builders in `src/render/models.ts` change; all budgets and accessors stay.
**Tech Stack:** TypeScript, Three.js, Vitest, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-12-ninja-cast-design.md`

## Global Constraints
- Original IP: no MK-style ninja (solid single-colour suit + full face mask; one costume in many colours; spear/ice). Faces visible.
- Per model ≤ 1,500 triangles, ≤ 6 materials, ≤ 8 meshes; +z forward; sits on y = 0; clone-safe accessors.
- Colours exactly as the spec table; no two characters share a main colour.

## Review Focus
1. Faces must read at phone race distance (head size, contrast) — screenshot check.
2. Portraits (head-and-shoulders) must show the face, not the back of the head.
3. Spinner (Iron Mantis gear pack) still found by `getSpinner` on a clone.

### Task 1: Ninja models and palettes
**Files:** Modify `src/game/characters.ts` (colors only), `src/render/models.ts` (three builders), `tests/unit/models.test.ts` (palette test); regenerate `docs/lookdev-v2.png`.
- [ ] Step 1: test — `CHARACTERS` primary/secondary equal the spec hex values; existing budget/axis/clone tests unchanged. Run → FAIL.
- [ ] Step 2: update colours and rebuild the three models per the spec Look column. Run unit tests → PASS.
- [ ] Step 3: `npm run build`, full `npx playwright test --trace off` → PASS; screenshot `docs/lookdev-v2.png` (844×390, dsf 2) and a race screenshot `docs/race-v3.png`; check faces read.
- [ ] Step 4: commit `feat: original human ninja cast`.

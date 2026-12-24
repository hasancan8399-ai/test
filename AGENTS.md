# Morvia Engineering Standards

This repository hosts **Morvia** — a global-first, bilingual (English default + Turkish) personal life & action companion engineered for both **GitHub Pages** and **iOS App Store / Google Play (Capacitor)**.

## Permanent Principles

- **Bilingual Parity (EN / TR):** Every user-facing string MUST live in `src/i18n/en.js` and `src/i18n/tr.js` with 100% 1:1 key parity. Zero hardcoded UI text.
- **Accessibility & Touch Craft:** Never set `user-scalable=no`. Every primary mobile control must provide ≥44×44px touch targets, clear focus states, and WCAG AA+ contrast across Dark, Light, and OLED themes.
- **Offline-First & Zero API-Key Wall:** Core planning, micro-step slicing, day recalibration, focus sessions, and coaching work immediately offline with zero required external keys. Optional cloud LLM keys are sent strictly via HTTP headers and never logged or committed.
- **Dual-Target Shipping:** Maintain relative `./` paths for GitHub Pages (`https://hasancan8399-ai.github.io/test/`) and clean `dist/` output for Capacitor (`app.morvia.companion`).
- **Zero-Defect QA Gate:** Run `python scripts/build.py` and verify live across Mobile (`390×844`) and Desktop (`1440×900`), Dark & Light, English & Turkish with 0 console errors, 0 404s, 0 overlaps, and 0 mojibake before finishing.

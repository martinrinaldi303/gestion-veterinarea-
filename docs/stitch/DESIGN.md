---
name: Clinical Precision
colors:
  surface: '#f0fcf8'
  surface-dim: '#d0ddd9'
  surface-bright: '#f0fcf8'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eaf6f3'
  surface-container: '#e4f1ed'
  surface-container-high: '#deebe7'
  surface-container-highest: '#d9e5e2'
  on-surface: '#131e1c'
  on-surface-variant: '#3e4944'
  inverse-surface: '#273330'
  inverse-on-surface: '#e7f3f0'
  outline: '#6e7a74'
  outline-variant: '#bdc9c3'
  surface-tint: '#006b54'
  primary: '#006b54'
  on-primary: '#ffffff'
  primary-container: '#16866b'
  on-primary-container: '#ffffff'
  inverse-primary: '#77d8b9'
  secondary: '#35675b'
  on-secondary: '#ffffff'
  secondary-container: '#b6ebdb'
  on-secondary-container: '#3a6b5f'
  tertiary: '#0052da'
  on-tertiary: '#ffffff'
  tertiary-container: '#336df5'
  on-tertiary-container: '#ffffff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#93f5d4'
  primary-fixed-dim: '#77d8b9'
  on-primary-fixed: '#002118'
  on-primary-fixed-variant: '#00513f'
  secondary-fixed: '#b8edde'
  secondary-fixed-dim: '#9dd1c2'
  on-secondary-fixed: '#00201a'
  on-secondary-fixed-variant: '#1b4f44'
  tertiary-fixed: '#dbe1ff'
  tertiary-fixed-dim: '#b4c5ff'
  on-tertiary-fixed: '#00174b'
  on-tertiary-fixed-variant: '#003ea8'
  background: '#f0fcf8'
  on-background: '#131e1c'
  surface-variant: '#d9e5e2'
typography:
  headline-xl:
    fontFamily: Inter
    fontSize: 2rem
    fontWeight: '600'
    lineHeight: 2.5rem
    letterSpacing: -0.025em
  headline-lg:
    fontFamily: Inter
    fontSize: 1.5rem
    fontWeight: '600'
    lineHeight: 2rem
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 1.25rem
    fontWeight: '600'
    lineHeight: 1.75rem
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Inter
    fontSize: 1.125rem
    fontWeight: '600'
    lineHeight: 1.5rem
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter
    fontSize: 1rem
    fontWeight: '400'
    lineHeight: 1.5rem
  body-md:
    fontFamily: Inter
    fontSize: 0.875rem
    fontWeight: '400'
    lineHeight: 1.25rem
  body-sm:
    fontFamily: Inter
    fontSize: 0.75rem
    fontWeight: '400'
    lineHeight: 1rem
  tabular-data:
    fontFamily: Inter
    fontSize: 0.875rem
    fontWeight: '500'
    lineHeight: 1.25rem
  label-md:
    fontFamily: Inter
    fontSize: 0.8125rem
    fontWeight: '500'
    lineHeight: 1rem
    letterSpacing: 0.005em
  label-sm:
    fontFamily: Inter
    fontSize: 0.6875rem
    fontWeight: '600'
    lineHeight: 0.875rem
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.5rem
  gutter-desktop: 1.5rem
  margin-desktop: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1.25rem
  space-xl: 2rem
---

## Brand & Style

This design system establishes an ultra-refined, utilitarian aesthetic tailored for modern veterinary medicine and clinical operations management. Rejecting the playful, cartoonish clichés commonly found in pet-care applications, the system aligns itself with the calibrated rigor of high-grade developer platforms and financial interfaces like Stripe, Linear, and Notion.

The target audience encompasses veterinary surgeons, clinical directors, practice managers, and specialized nurses who handle complex medical schedules, dosage calculations, and critical patient telemetry under operational pressure.

Key tenets:
- **Clinical Serenity:** Information architecture prioritizes calm clarity through disciplined hierarchy, high-legibility tabular figures, and balanced neutral whitespace.
- **High-Density Utility:** Layouts facilitate dense diagnostic and operational data scanning without cognitive fatigue.
- **Understated Premium:** Surfaces communicate reliability and hygiene through subtle micro-borders, controlled depth, and purposeful, non-distracting visual accents.

## Colors

The palette establishes an authoritative, clinical environment rooted in deep botanical greens and precision neutrals.

- **Primary (`#16866B`):** Applied to primary actions, interactive states, confirmed medical statuses, and primary brand indicators.
- **Dark Green Accent (`#164B40`):** Used for high-emphasis navigation states, contextual action toolbars, header elements, and high-priority metrics.
- **Canvas & Background (`#F5F7F6`):** The foundational viewport canvas tone, providing soft contrast against pure white cards without harsh glare.
- **Surfaces & Cards (`#FFFFFF`):** High-density workspace tiles, dialogs, drawers, and nested containers.
- **Borders & Dividers (`#E5EBE8`):** Precise 1px boundaries defining structural architecture and card separation.
- **Typography:**
  - Primary text (`#202B29`): High-legibility, dark mineral tone for headings, core tabular values, and critical labels.
  - Secondary / Muted text (`#788580`): Mid-tone slate for supporting medical metadata, units of measurement, timestamps, and de-emphasized structural titles.
- **Clinical Status Accents:**
  - Complete / Safe / Verified: `#16866B` (Pair with tint `rgba(22, 134, 107, 0.08)`)
  - Warning / Impending Dosage / Due Soon: `#D97706` (Pair with tint `rgba(217, 119, 6, 0.08)`)
  - Active Observation / Diagnostic In-Progress: `#2563EB` (Pair with tint `rgba(37, 99, 235, 0.08)`)

## Typography

Inter serves as the sole type family, chosen for its structural neutrality, micro-legibility, and tabular font-feature support. 

- **Numerical & Tabular Integrity:** Always enforce `font-feature-settings: "tnum" 1` for medical dosage displays, patient heart rates, surgical timelines, financial records, and timestamps.
- **Hierarchy:** Reserve medium and semi-bold weights strictly for scan points (patient identification tags, metrics, section headers). Body text defaults to regular 400 weight to maintain high visual respiration across dense clinical charts.
- **Micro-Labels:** Use uppercase tracking (`letter-spacing: 0.04em`) exclusively on `label-sm` for table headers, status tags, and metadata groupings.

## Layout & Spacing

The layout model employs a fluid multi-panel architecture inspired by productivity software: a fixed-width compact lateral navigation bar (collapsible between 64px icon-only and 240px full modes), paired with a flexible multi-column content stage.

- **Responsive Grid:**
  - **Desktop (>= 1280px):** 12-column fluid grid, 24px gutters, 32px outer canvas margin. Multi-pane panels support simultaneous patient dossier and medical chart review.
  - **Tablet (768px - 1279px):** 8-column layout, 16px gutters, 24px margins. Ancillary side-drawers fold into overlays or sheet panels.
  - **Mobile (< 768px):** 4-column layout, 12px gutters, 16px margins. Sidebar transitions to an off-canvas drawer; multi-metric dashboards collapse into vertical stacked cards.
- **Rhythm:** Spacing follows a 4px base increments. Strict spacing rhythm separates disparate patient entries using `space-lg`, while internal component elements maintain tight groupings via `space-xs` and `space-sm`.

## Elevation & Depth

This design system avoids high-blur, decorative dropshadows, relying instead on structural 1px borders paired with subtle, calibrated micro-shadows.

- **Level 0 (Flat / Canvas):** Applied to the main application background (`#F5F7F6`).
- **Level 1 (Cards, Tables, Panels):** Surfaces use pure white (`#FFFFFF`) with a 1px border (`#E5EBE8`) and an ambient micro-shadow: `0 1px 2px 0 rgba(32, 43, 41, 0.03)`.
- **Level 2 (Hover States, Active Cards):** On hover or row highlight: `0 2px 4px -1px rgba(32, 43, 41, 0.06), 0 1px 2px -1px rgba(32, 43, 41, 0.04)`.
- **Level 3 (Dropdowns, Command Palette, Modals):** Elevation for floating utilities uses: `0 10px 15px -3px rgba(32, 43, 41, 0.08), 0 4px 6px -4px rgba(32, 43, 41, 0.04)` combined with a crisp 1px border (`#E5EBE8`).

## Shapes

The design system standardizes on a balanced, restrained corner radius (`0.5rem` / 8px) to project precision and modern ergonomics without feeling overly rounded or informal.

- **Base Elements (`rounded`, 8px):** Standard buttons, text inputs, status badges, table containers, and card shells.
- **Large Panels (`rounded-lg`, 16px):** Outer application viewports, patient profile master headers, clinical modal dialogues.
- **Micro Elements (4px):** Checkboxes, nested status pills within tables, and compact metric indicators.

## Components

### Buttons
- **Primary:** Background `#16866B`, text `#FFFFFF`, 0.5rem radius, height 36px (compact) or 40px (standard). Hover state: `#164B40`. Focused: 2px ring offset with `#16866B`.
- **Secondary:** Background `#FFFFFF`, border 1px `#E5EBE8`, text `#202B29`. Hover: background `#F5F7F6`, border `#D5DDD9`.
- **Ghost / Subtle:** Background transparent, text `#788580`. Hover: background `#F5F7F6`, text `#202B29`.

### Badges & Status Chips
- Rendered in uppercase 11px semi-bold (`label-sm`).
- Built with a subtle 1px border and a tinted background:
  - **Completed / Verified:** Text `#16866B`, background `rgba(22, 134, 107, 0.08)`, border `rgba(22, 134, 107, 0.2)`.
  - **Impending / Due Dosage:** Text `#D97706`, background `rgba(217, 119, 6, 0.08)`, border `rgba(217, 119, 6, 0.2)`.
  - **Under Observation:** Text `#2563EB`, background `rgba(37, 99, 235, 0.08)`, border `rgba(37, 99, 235, 0.2)`.

### Input Fields & Controls
- **Inputs:** Height 36px, background `#FFFFFF`, border 1px `#E5EBE8`, text `#202B29`, placeholder `#788580`. Focused state shifts border to `#16866B` with a subtle `0 0 0 1px #16866B` inner ring.
- **Checkboxes & Radios:** 16px dimensions, 4px radius for checkboxes, border 1px `#788580`. Checked state renders background `#16866B` with crisp white checkmark/dot iconography.

### Cards & Data Tables
- **Cards:** White canvas, 1px `#E5EBE8` boundary, 8px radius. Card headers feature explicit border-bottom dividers and unified 12px padding.
- **Tables:** Compact rows (40px default height), zebra-striping avoided in favor of 1px horizontal `#E5EBE8` rules. Hover states shift background to `#F5F7F6`. Header columns utilize uppercase `label-sm` with tabular numerical alignment right-aligned for dosage, weight, and financial figures.

### Specialized Veterinary Modules
- **Dosage Ticker / Pet Vitals Pill:** Compact inline metric units (e.g., `4.2 kg`, `110 bpm`) with bold tabular values and muted unit suffixes.
- **Lateral Navigation Sidebar:** Fixed left-hand rail, background `#FFFFFF` or subtle `#F5F7F6`, featuring 1px right border `#E5EBE8`. Navigation items display quiet icons paired with 13px medium labels; active routes receive a muted `#16866B` foreground and 4px vertical indicator notch.
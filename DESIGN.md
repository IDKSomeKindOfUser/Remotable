# Remotable design

Chosen on 2026-12-12 from mockup v3 (`.data/mockups/v3.html`, palette Lichen). Product context is in `PRODUCT.md`.

Character: a warm, quiet place, like a small coffee shop, not an office tool. Reference: Welcome to the Jungle job cards (bold editorial heading on a colored band, company cards with a cover and a logo overlapping it, neutral surfaces, one strong accent).

Signature detail: the card cover strip with the company mark overlapping its bottom edge. Everything else stays calm.

## Color tokens

Light and dark follow `prefers-color-scheme`, with a manual toggle that sets `data-theme` on `<html>`.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | #F3F1EB | #161917 | page |
| `--surface` | #FFFFFF | #1E2220 | cards, drawer, inputs |
| `--surface-2` | #EAE7DF | #282D2A | matched-skill chips, quiet fills |
| `--ink` | #222823 | #ECEEE8 | text, focus ring |
| `--ink-2` | #5E645D | #A5ABA3 | meta, secondary text |
| `--line` | #DFDBD1 | #323833 | borders |
| `--band` | #D5DBCB | #232B25 | header + hero band |
| `--band-ink` | #222823 | #ECEEE8 | text on the band |
| `--accent` | #B85735 | #E08463 | primary action only |
| `--accent-ink` | #FFFFFF | #161917 | text on accent |
| `--fit-bg` / `--fit-ink` | #DCE6D3 / #2F5A32 | #22352A / #A6D2A9 | verdict "You fit" |
| `--maybe-bg` / `--maybe-ink` | #F4E3C3 / #7A5410 | #3A2F1A / #E6C17E | verdict "Worth a try" |
| `--no-bg` / `--no-ink` | #F3D9D1 / #973624 | #3E2420 / #EFA594 | verdict "Not a fit", missing required skill |

Cover tones `--tone-1` … `--tone-6`: light #E6D5C3 #D9C2B4 #CBD3C1 #C7D0D6 #D8CCD6 #E3DAB8, dark #3A322A #3D2F29 #2E3A2E #2C343B #3A2F38 #3A3626. A company always gets the same tone: (sum of char codes of the company name) % 6 + 1.

Accent appears only on the primary button (Search, "Open on {Source}"), checked checkboxes (`accent-color`), the "Edit skills" link underline and `::selection`. Green appears only in the verdict badge and the small check icon on matched skills. The focus ring is always `--ink`, 2px, offset 2px.

## Type

Both fonts cover Latin and Cyrillic (the site has EN and RU). Load them with `next/font/google`, subsets `latin` and `cyrillic`.

- Display: Geologica 600–800. Hero heading 52px/1.05, weight 800, letter-spacing -0.03em, 36px below 720px. Drawer title 26px/800. Card title 18px/1.3, weight 700, -0.01em. Section headings 18px/700. Wordmark 22px/800, -0.03em.
- Body: Onest 400/500/600, 15px/1.5. Meta 13px. Chips 13px/500. Group labels 13px/600. Hero subtitle 16px.
- `font-variant-numeric: tabular-nums` on counts and salaries.

## Layout

- Header and hero share `--band`: wordmark on the left, EN/RU and theme buttons on the right, then the heading, the subtitle with counts and sources, and one large search field (56px tall, radius 14px, button inside it on the right).
- Below the band on `--bg`: a filter sidebar (country, verdict with counts, seniority, your skills, "Edit skills") and the results area. Above the grid: "12 of 158 jobs" on the left, sort on the right.
- Grid: 2 columns on desktop, 1 below 720px. On a phone the sidebar becomes a "Filters" button.
- Content max width matches the hero. No horizontal scroll at 390px.

## Components

- **Job card**: `--surface`, 1px `--line`, radius 16px, no shadow. The cover strip is 76px tall in the company tone, with the verdict badge at the top right. The company mark is a 52px square with radius 12px, `--surface` fill, 1px `--line` border and the initial in Geologica 22px/800. It overlaps the cover edge by half, with the company name to its right. Below it: the title, a meta row with icons (location, seniority, salary, posted), one line with the main reason when the verdict is not a fit (country, then missing skills; verdict icon, `--no-ink` or `--maybe-ink`), chips, then "via {Source}". On hover the card lifts 2px and the border darkens. The whole card opens the drawer, so it is keyboard focusable.
- **Skill chips**: matched has a `--surface-2` fill and a check icon in `--fit-ink`. Missing required has a thin `--no-ink` outline and a minus icon. Missing nice-to-have and "+N more" have a dashed `--line` outline and `--ink-2` text. Cards show up to 5 missing skills, then "+N more".
- **Verdict badge**: pill, 13px/600, verdict colors, with an icon (circle-check, circle-dashed, circle-x).
- **Mark buttons**: a row under a thin line at the bottom of the card: Applied, Later, Hide, each an icon with a label, 34px tall, 44px on a phone. The active one has a `--surface-2` fill. "Applied December 28" or "Back on January 6" sits on the source line.
- **Job lists**: All, Later, Applied, Hidden with counts above the grid, plain text with a 2px `--ink` underline on the active one. On a phone the count goes under the label.
- **Drawer** ("Why this verdict"): a native `<dialog>` opened with `showModal()`, `min(560px, 100vw)` wide, slides in from the right over 220ms. It has a 96px cover in the company tone with a 64px mark overlapping it, then the title and meta, "Open on {Source}" (primary) and "Save", then groups You have / Missing, required / Missing, nice to have, then Location. Esc, a backdrop click and the round close button close it, and focus returns to the card. On a phone it is full width with a Back button.

## Icons and motion

- Lucide via `lucide-react`, 16px, stroke 1.75. No emoji.
- Motion: the card lift and the drawer slide only. Both are off under `prefers-reduced-motion`.

## Avoid

Gradients, glass, glows, shadows on cards, colored side bars on cards, a colored circle behind every icon, badges outside the verdict, uppercase eyebrow labels, and Inter or system fonts as the visible face.

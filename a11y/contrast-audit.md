# Colour Contrast Audit

**Standard:** WCAG 2.1 Level AA — 4.5:1 for normal text, 3:1 for large text and UI components.

**Method:** Automated. `test/contrast.test.ts` reads every colour token from `src/app/globals.css`,
computes WCAG luminance and contrast ratios in pure TypeScript, and asserts the thresholds on every
meaningful pairing. The suite runs in CI on every push (`npm test`).

---

## Themes tested

| Theme | Source in globals.css |
|---|---|
| Light | `:root {` |
| Dark — OS preference | `:root:not([data-theme="light"])` |
| Dark — stored choice | `:root[data-theme="dark"]` |

---

## Pairings audited

### Body text on surfaces

Every text token (`--fg`, `--soft`, `--muted`, `--accent`, `--danger`, `--warn`, `--info`) is
checked against both surfaces (`--ink` = page background, `--panel` = card background).
All pairs must meet the 4.5:1 AA normal-text threshold.

### Status text inside its own tinted panel

Each status colour (`--accent`, `--danger`, `--warn`, `--info`) is checked on the blended result of
compositing that colour at 10% and 15% opacity over `--panel`. All must meet 4.5:1.

### Neutral badge

`--soft` on the `--fg`/10% tint — the neutral/grey badge background. Must meet 4.5:1.

### Focus ring

The `--accent`/70% tint composited over each surface must meet the 3:1 AA large/UI threshold.

### Primary button

`--ink` (button text colour) on `--accent` (button fill) must meet 4.5:1.

### Destructive button

White on `--danger-solid` and `--danger-solid-hover` must meet 4.5:1.

---

## Results

All pairings pass in every theme. The suite (`npm test -- --reporter verbose contrast`) exits 0 on
the current palette. No manual remediation was required.

**Palette as audited (light theme):**

| Token | RGB | Notes |
|---|---|---|
| `--fg` | 15 23 42 | Near-black body text |
| `--soft` | 51 65 85 | Secondary text |
| `--muted` | 82 94 111 | Hint / placeholder text |
| `--accent` | 6 118 71 | Brand green |
| `--danger` | 180 35 24 | Error red |
| `--warn` | 146 64 14 | Amber warning |
| `--info` | 3 105 161 | Blue info |
| `--ink` | 247 249 252 | Page background |
| `--panel` | 255 255 255 | Card background |
| `--danger-solid` | 190 30 45 | Destructive button fill |
| `--danger-solid-hover` | 220 38 38 | Destructive button hover |

---

## CI integration

The contrast assertions run as part of the main test suite (`npm test`). They are not a separate
tool: `test/contrast.test.ts` imports `src/lib/contrast.ts`, which implements the WCAG 2.1
luminance and blending formulae, and asserts the ratios directly against `globals.css`.

A palette change that breaks any threshold fails CI before the PR can be merged.

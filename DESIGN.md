---
name: wecan-maintenance
description: Design system for the wecan maintenance & rental system (admin web, customer app, technician app). Layout and component rules follow a Stripe-inspired operational-dashboard language (navy ink on near-white surfaces, one strong primary per area, pill buttons, hairline cards with soft blue shadows, tabular figures for money), re-coloured with the wecan brand blues. Arabic-first, right-to-left.
source: Adapted from designs/stripe.md in the awesome-design-md skill (github.com/VoltAgent/awesome-design-md, MIT). No Stripe branding, fonts or assets are used.

colors:
  brand: "#0b9eda"          # wecan signature blue (logo) — accents, active states, charts, never as text on white
  primary: "#0a7fb5"        # buttons/links (white text passes AA)
  primary-deep: "#086896"   # hover
  primary-press: "#06506f"  # pressed
  brand-sky: "#66bee0"      # logo mid-blue — chart series 2, soft highlights
  brand-mist: "#9bcce2"     # logo light-blue — chart series 3, selected backgrounds
  brand-ice: "#e6f4fb"      # tinted surfaces, selected rows
  ink: "#0d253d"            # body text, dark app shell
  ink-secondary: "#273951"
  ink-mute: "#64748d"       # secondary text, labels
  brand-gray: "#5a595c"     # logo wordmark gray
  canvas: "#ffffff"
  canvas-soft: "#f6f9fc"    # page background
  hairline: "#e3e8ee"       # borders, dividers
  hairline-input: "#a8c3de" # input borders
  shell: "#0d253d"          # sidebar / app bar (dark-app shell)
  success: "#15803d"
  warning: "#b45309"
  danger: "#c81e4b"         # ruby-derived; errors and destructive actions only
  violet: "#6d28d9"         # "in progress" status

typography:
  family: "'IBM Plex Sans Arabic', system-ui, sans-serif"  # Arabic + Latin, free (Google Fonts)
  display: { size: 28px, weight: 600, lineHeight: 1.25 }
  heading-lg: { size: 22px, weight: 600, lineHeight: 1.3 }
  heading-md: { size: 18px, weight: 600, lineHeight: 1.4 }
  body: { size: 15px, weight: 400, lineHeight: 1.6 }
  body-sm: { size: 13px, weight: 400, lineHeight: 1.5 }
  caption: { size: 12px, weight: 500, lineHeight: 1.4 }
  numbers: "font-variant-numeric: tabular-nums — every amount, count and counter"
  note: "No letter-spacing on Arabic text (it breaks letter joining)."

rounded: { xs: 4px, sm: 6px, md: 8px, lg: 12px, xl: 16px, pill: 9999px }
spacing: { xs: 4px, sm: 8px, md: 12px, lg: 16px, xl: 24px, xxl: 32px }

elevation:
  level-1: "0 1px 3px rgba(0,55,112,0.08)"                                  # cards on white
  level-2: "0 8px 24px rgba(0,55,112,0.08), 0 2px 6px rgba(0,55,112,0.04)"   # floating panels, menus, dialogs
  brand-band: "linear-gradient(135deg, #0d253d 0%, #0a7fb5 55%, #66bee0 100%)" # login hero / page header band
---

# wecan maintenance — design rules

## Character
Calm, precise, operational. Near-white canvas, navy ink, one confident blue. The brand
appears through the logo, the active-state blue and a single gradient band (login and
dashboard header) — not through decoration everywhere.

## Layout
- Admin web: dark navy sidebar (`shell`) on the right (RTL), white top bar with hairline
  bottom border, content on `canvas-soft` with 24px padding, max width ~1280px.
- Mobile: navy app bar, `canvas-soft` background, white cards with 12px radius, 16px gutters.

## Components
- **Buttons:** pill (9999px), 8×16 padding (mobile min height 48px). Primary = filled
  `primary`; secondary = white with `hairline` border and `ink` text; destructive = `danger`.
  One primary button per area.
- **Cards:** white, 1px `hairline` border, 12px radius, `level-1` shadow, 16–24px padding.
  Card titles 15px/600, labels in `ink-mute`.
- **Inputs:** 6px radius, 1px `hairline-input` border, focus ring 3px `brand-ice` + `primary` border.
- **Status chips:** pill, 12px/500 text on a 10%-tint of the status colour.
  New = danger, Assigned = primary, In progress = violet, Waiting customer = warning,
  Closed = success, Cancelled = ink-mute.
- **Tables:** header row on `canvas-soft`, 13px/600 `ink-mute`; rows 14px with hairline
  dividers; numbers right-aligned in LTR runs, tabular figures.
- **Stat tiles:** label 13px `ink-mute`, value 26px/600 tabular, optional thin accent bar
  at the start edge in the series colour.
- **Charts:** categorical series order brand (#0b9eda) → chart-orange (#e07a1f) (validated pair, CVD-safe); single-series bars use brand; gridlines `hairline`;
  no 3D, no gradients inside bars.

## Do / Don't
- Do keep Arabic labels short and the layout right-to-left everywhere.
- Do use the full wecan logo on login screens and the sidebar; the X mark alone for icons.
- Don't place `brand` (#0b9eda) text on white (low contrast) — use `primary` for text.
- Don't introduce new accent colours outside this file.

## Admin web — v2 (Airtable-inspired, replaces the Stripe look on the web panel)

Source: `designs/airtable.md` from the awesome-design-md skill (MIT). Sober workflow software: white canvas, dark-ink type, colour only where it carries meaning. The mobile apps still use v1 above until they are restyled.

colors (admin-web/tailwind.config.js):
  ink: "#181d26"            # text, primary buttons (dark ink, not blue)
  ink-secondary: "#3d434d"
  ink-mute: "#6b717c"       # labels, hints
  canvas: "#ffffff"         # cards, sidebar, header
  canvas-soft: "#f6f7f9"    # page background, hover rows
  hairline: "#e5e7eb"       # borders, dividers
  hairline-input: "#cfd3da"
  primary: "#0a6fa3"        # links and the active nav icon only
  brand: "#0b9eda"          # wecan logo blue: active nav bar, chart series 1
  success: "#1f7a3d"  warning: "#9a5b00"  danger: "#b4232f"
  status badges: soft tint background + 1px inset ring + coloured dot (e.g. danger on #fcecee)

rules:
  - Light sidebar (white, hairline border) with the logo straight on it; active item = soft grey fill, ink text, blue icon, 3px brand bar on the inner edge.
  - Buttons 8px radius, 36px high. Primary = ink; secondary = white with hairline-input border; destructive page actions are ghost buttons in danger text, solid red only inside confirm dialogs.
  - Cards: 12px radius, hairline border, no shadow; headers without a divider line.
  - No gradients, no emoji, no coloured side-stripes on cards.
  - The one signature element: the ticket pipeline on the home page (جديد ← معيّن لفني ← جاري العمل ← بانتظار العميل). It is a real sequence, each stage links to its filtered list, and only the "جديد" stage turns red when it has tickets.
  - Figures use Western digits (`ar-EG-u-nu-latn`) so 0 never renders as a dot and numbers match phones and serials; zero counts read "لا يوجد".

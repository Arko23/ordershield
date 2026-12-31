# OrderShield — Design System (`Nothing OS` Inspired)

## 1. Design Philosophy
OrderShield adopts a hardware-inspired, ultra-minimal **Nothing OS** aesthetic designed for high-speed Bangladeshi F-Commerce order operators who work in dense, long shifts:
- **Zero visual clutter**: Deep OLED black surfaces, razor-sharp 1px architectural borders, generous negative space.
- **High-contrast telemetry**: Monospace tabular readouts for stock counts, BDT prices, phone numbers, and fraud scores.
- **Signature Accent — Plain Yellow (`#FFD600`)**: Replaces Nothing's traditional red with high-visibility industrial yellow (`#FFD600`) for active states, primary CTAs, focus rings, alert badges, and the AI parser laser scanline.
- **Tactile Kinetic Motion**: Smooth, physics-driven Framer Motion (`motion/react`) springs — sliding pill nav, staggered card reveals, and mechanical press states.

## 2. Color Tokens
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#000000` | Root page background + dot-matrix grid overlay |
| `--bg-surface` | `#111111` | Primary cards, panels, modals, table rows |
| `--bg-elevated` | `#181818` | Hover surfaces, dropdowns, code/chat input wells |
| `--border-hairline` | `#262626` | 1px borders on all cards, inputs, dividers |
| `--border-active` | `#404040` | Hover/subtle focus borders |
| `--accent-yellow` | `#FFD600` | Primary CTAs, active nav pills, focus rings, scanline laser, high-risk & alert indicators |
| `--accent-yellow-dim` | `rgba(255, 214, 0, 0.14)` | Subtle yellow tinted badges, active row highlight |
| `--text-primary` | `#FAFAFA` | Headings, primary data values |
| `--text-secondary` | `#A3A3A3` | Labels, metadata, helper copy |
| `--text-muted` | `#666666` | Placeholders, disabled controls, subtle timestamps |

> **Color Rule**: Do NOT use red as a brand or primary accent color. Express risk tiers (`LOW`, `MEDIUM`, `HIGH`) through monochrome-to-yellow contrast, dot-matrix signal meters, and crisp bordered badges (`LOW`: `#262626` subtle badge; `MEDIUM`: `#FFD600` outlined badge; `HIGH`: solid `#FFD600` fill with `#000000` bold text + pulsing yellow dot).

## 3. Dot-Matrix Background & Surface Geometry
- **Dot-Matrix Canvas**:
  ```css
  background-color: #000000;
  background-image: radial-gradient(#262626 1px, transparent 1px);
  background-size: 20px 20px;
  ```
- **Cards**: `#111111` fill, `1px solid #262626`, crisp radius (`12px` / `rounded-xl` for panels, `9999px` / `rounded-full` for pills and status chips).
- **Dividers**: Dashed or dotted `1px` rules (`border-dashed border-[#262626]`) evoking thermal order slips and Nothing widgets.

## 4. Typography
- **Display / UI Sans**: `Space Grotesk` or `Inter` — tight tracking (`-0.02em`) on headlines, uppercase tracked micro-labels (`0.12em` tracking, `11px` size).
- **Data / Telemetry Mono**: `JetBrains Mono` with `font-variant-numeric: tabular-nums` for SKUs, stock counters (`AVAIL 14 / RES 03`), BDT currency (`৳1,450`), BD phones (`01711-XXXXXX`), order codes (`OS-0042`), and fraud scores (`84/100`).

## 5. Motion System (`motion/react`)
All animations use `motion/react` with cohesive spring physics:
- **Tactile Spring**: `{ type: "spring", stiffness: 420, damping: 32, mass: 0.8 }` (sliding pill nav, modal pop-ins, active tabs).
- **Staggered Entrance**: Container `staggerChildren: 0.05` with child `opacity: 0 -> 1`, `y: 12 -> 0` for KPI cards, order rows, and inventory grids.
- **Sliding Pill Navigation**: Shared `layoutId="nav-active-pill"` yellow (`#FFD600`) pill with black (`#000000`) text smoothly gliding between routes/tabs.
- **AI Parser Laser Scanline**: While Gemini parses Banglish chat text, a crisp `2px` `#FFD600` horizontal laser line with soft yellow vertical glow sweeps continuously top-to-bottom over the chat input box, accompanied by dot-matrix status telemetry (`PARSING BANGLISH STREAM...`).
- **Stock Lock Feedback**: Numeric pulse + yellow border flash when `availableStock` shifts to `reservedStock`.

## 6. Core Views
1. **`/login` & `/onboarding`**: Centered `#111111` monolith card over dot-matrix canvas; Email + Google Sign-In buttons; shop creation step.
2. **`/dashboard`**: Operator command center — KPI widgets (Locked Stock, Pending COD, High-Risk Blocked, Return Rate) + live order feed.
3. **`/orders` & AI Parser**: Split-pane or drawer workflow — paste Banglish Messenger/WhatsApp text -> yellow laser scan -> inspect parsed JSON & live COD Fraud Score -> idempotent one-click lock & create.
4. **`/inventory`**: SKU grid/table displaying live `availableStock` vs `reservedStock` dual meters and low-stock yellow indicators.
5. **`/admin`** (`ADMIN` role only): Platform-wide shop directory (Approve/Suspend) + Global Fraud Blacklist manager.

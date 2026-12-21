# HamComms — UI Style Guide

**Version:** 0.1 (Draft)
**Date:** 2026-12-01
**Related:** [Requirements.md](Requirements.md), [TechnicalRequirements.md](TechnicalRequirements.md) (React, Tailwind CSS v4, accessibility rules TR-9.x)
**Assets:** [ui-assets/icons/](ui-assets/icons/) (production icon files), [ui-assets/reference/](ui-assets/reference/) (reference images)

---

## 1. Design Concept

HamComms's look is based on the front panel of a commercial amateur radio transceiver: a backlit amber display set into a dark chassis, labels printed in small capitals, physical-looking keys and knobs, and a spectrum scope with a waterfall underneath.

The theme exists to make the app feel familiar and enjoyable to radio operators. It must never cost usability or accessibility.

### 1.1 Principles

1. **Readable first.** Every text color meets WCAG 2.2 AA contrast (4.5:1 for body text, 3:1 for large text and graphics). Decorative effects such as glow are applied only where they don't reduce contrast.
2. **Two modes, one system.** Dark mode (amber on black) and light mode (deep amber on warm paper) use the same tokens and the same components. Only the token values change.
3. **Hardware metaphors with meaning.** Every radio-style control does a real job. The VFO knob tunes a time cursor, softkeys switch sections, LEDs show which item is active, and the S-meter shows staffing. Never add ornament that looks interactive but isn't.
4. **Status is never color alone.** Every status color is paired with a text label (STAFFED, SHORT 1, UNSTAFFED) and, where possible, a shape or position difference.
5. **Built for the field.** Operators use phones outdoors at aid stations. Touch targets are at least 44 × 44 px, body text on mobile is at least 16 px, and light mode is tuned for direct sunlight.
6. **Original design.** The look is inspired by radio equipment in general. It must not copy any manufacturer's screen layouts, logos or trade dress.

---

## 2. Color

### 2.1 Palettes

| Dark mode | Light mode |
|---|---|
| ![Dark palette](ui-assets/reference/palette-dark.svg) | ![Light palette](ui-assets/reference/palette-light.svg) |

### 2.2 Tokens

All colors are defined as CSS custom properties prefixed `--ro-`. Components use only these tokens, never raw hex values.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--ro-bg` | `#0B0B0C` chassis | `#F3EFE6` paper | Page background |
| `--ro-panel` | `#141416` | `#FFFFFF` | Cards, panels, list rows |
| `--ro-lcd` | `#1C1407` | `#FFF1CF` | Display fields: readouts, inputs, meters |
| `--ro-screen` | `#120D05` | `#FFF8E8` | Inside a device bezel (coverage screen) |
| `--ro-track` | `#1A1309` | `#F6EBD3` | Empty track behind waterfall bars |
| `--ro-line` | `#3A3122` | `#D6C8A8` | Borders, dividers |
| `--ro-line-subtle` | `#2E2A22` | `#E4DAC4` | Panel outlines |
| `--ro-accent` | `#FFB000` | `#FFB000` | Fill for primary buttons, ASSIGNED tag |
| `--ro-on-accent` | `#140E00` | `#140E00` | Text on `--ro-accent` |
| `--ro-accent-text` | `#FFB000` | `#8A5200` | Amber text, readouts, outline buttons |
| `--ro-accent-fill` | `#FFB000` | `#C47A00` | Meter segments, bars, active LEDs, focus ring |
| `--ro-label` | `#C99A3A` | `#6B4E12` | Small-caps labels, secondary text |
| `--ro-text` | `#F2E6CF` | `#1C1407` | Body text |
| `--ro-text-soft` | `#CDBF9F` | `#4A3A1C` | Descriptions, helper text |
| `--ro-ok` | `#4FD1E8` | `#00718A` | STAFFED status, time cursor |
| `--ro-alert` | `#FF6B5B` | `#B3261E` | UNSTAFFED status, destructive actions, errors |
| `--ro-off` | `#3A3122` | `#EADDBF` | Unlit LEDs and meter segments |
| `--ro-key` | `#1E1E21` | `#FBF8F1` | Key and knob cap face |
| `--ro-key-border` | `#34343A` | `#CFC3AA` | Key outline |
| `--ro-key-edge` | `#050505` | `#BDB09A` | 3 px bottom edge that gives keys depth |
| `--ro-knob-a` / `--ro-knob-b` | `#26262B` / `#141416` | `#E6DFD0` / `#CFC5B0` | Alternating knurl ridges on knobs |
| `--ro-bezel` | `#1A1A1D` | `#E2DACB` | Device bezel around the coverage screen; softkey bar |
| `--ro-wf-full` / `-text` | `#FFE7A8` / `#140E00` | `#5C3400` / `#FFF8E8` | Waterfall bar, fully staffed (§7.1) |
| `--ro-wf-short` / `-text` | `#C68800` / `#140E00` | `#E6AB3C` / `#1C1407` | Waterfall bar, short (§7.1) |
| `--ro-wf-empty` / `-text` | `#302005` / `#F2E6CF` | `#FCEDCB` / `#1C1407` | Waterfall bar, unstaffed (§7.1) |

**Why amber is split into three tokens:** In dark mode one amber works everywhere. On a light background, bright amber `#FFB000` has too little contrast for text or thin graphics. So light mode uses `--ro-accent-text` (deep amber, 6.4:1 on white) for text and `--ro-accent-fill` (mid amber, about 3.3:1) for meter segments and bars. Bright amber stays as a *fill* behind dark text, for example on primary buttons.

### 2.3 Status Colors

| Status | Token | Label | Meaning |
|---|---|---|---|
| Staffed | `--ro-ok` | `STAFFED` | All slots filled |
| Short | `--ro-accent-text` | `SHORT n` | Some slots filled, *n* still open |
| Unstaffed | `--ro-alert` | `UNSTAFFED` | No slots filled |
| Assigned | `--ro-accent` fill | `ASSIGNED` | The current operator is assigned here |
| Archived | `--ro-label`, dashed border | `ARCHIVED` | Read-only, archived record |

### 2.4 Glow (dark mode only)

In dark mode, amber readouts and lit LEDs get a soft glow that imitates a backlit display:

```css
--ro-glow-text: 0 0 10px rgb(255 176 0 / .45);   /* text-shadow on readouts */
--ro-glow-box:  0 0 8px  rgb(255 176 0 / .35);   /* box-shadow on lit LEDs, filled bars */
```

In light mode both values are `none`. Glow is used only on large readouts, lit LEDs and active meter fills. Never use it on body text.

### 2.5 Theme Switching

- The app follows the operating system's preference (`prefers-color-scheme`) by default.
- Users can override it with a Dark / Light / System setting in their profile. The choice is applied as `data-theme="dark"` or `data-theme="light"` on `<html>` and remembered.
- **Where it is:** Dark / Light / Auto buttons in the top bar. On screens under 640 px, signed-in members find the same three keys inside the account menu instead, so the top bar stays on one row with the callsign button at the right (NFR-1.9).

---

## 3. Typography

All three fonts are free and open source (SIL Open Font License), loaded from Google Fonts or self-hosted.

| Role | Font | Weights | Use |
|---|---|---|---|
| **Display / label** | Chakra Petch | 600, 700 | Headings, station names, button text, small-caps labels |
| **Readout** | Share Tech Mono | 400 | Times, dates, callsigns, counts, status tags: anything a radio would show on its display |
| **Body** | IBM Plex Sans | 400, 500, 600 | Paragraphs, form help text, list content |

### 3.1 Type Scale

| Style | Font | Size / line height | Case and spacing | Example |
|---|---|---|---|---|
| Page title | Chakra Petch 700 | 44 / 48 px (28 px on mobile) | Uppercase, +0.04em | AMBER HYBRID |
| Section heading | Chakra Petch 700 | 22 / 28 px | Uppercase, +0.06em | RIDGELINE 100K |
| Label | Chakra Petch 600 | 11–12 px | Uppercase, +0.12em | SLOTS NEEDED |
| Readout XL | Share Tech Mono | 40–48 px | +0.04em | 07:30–16:00 |
| Readout | Share Tech Mono | 14–22 px | +0.06em | N0CALL · 2/3 |
| Body | IBM Plex Sans 400 | 16 / 24 px (never below 16 px on mobile) | Sentence case | Check in with net control on arrival. |
| Small | IBM Plex Sans 400 | 13–14 px | Sentence case | Helper text, captions |

**Rules:**
- Small-caps labels are always uppercase with wide letter spacing, but the source text is written in normal case and uppercased with CSS (`text-transform: uppercase`), so screen readers don't spell them out letter by letter.
- Callsigns are always shown in the readout font, uppercase.
- Times use the 24-hour clock (`07:30`), with an en dash for ranges (`07:30–16:00`).
- Text must stay usable when enlarged to 200% (NFR-1.3).

---

## 4. Shape, Spacing and Depth

| Property | Value |
|---|---|
| Spacing unit | 4 px. Common steps: 4, 8, 12, 16, 24, 32, 48 |
| Corner radius | 2 px for tags · 4 px for keys, inputs and display fields · 6 px for panels · 14 px for device bezels · 46 px for phone frames |
| Borders | 1 px `--ro-line`. Inputs add a 2 px `--ro-accent-fill` bottom border |
| Key depth | 1 px `--ro-key-border` outline plus a 3 px `--ro-key-edge` bottom border. On press, reduce the bottom border to 1 px and move the key down 2 px |
| Knob depth | Drop shadow `0 6px 16px` (dark: black at 60%; light: brown at 22%) |
| Minimum touch target | 44 × 44 px (48 px or more on mobile where space allows) |

---

## 5. Icons

![Gear icons, dark mode](ui-assets/reference/icons-dark.svg)

![Gear icons, light mode](ui-assets/reference/icons-light.svg)

### 5.1 Drawing Rules

- 24 × 24 px grid with about 2 px of padding inside the edge.
- Stroke only (no fills), 1.75 px stroke width, round line caps and joins.
- Drawn with `stroke="currentColor"`, so an icon takes its color from the surrounding text.
- Shown at 16, 20, 24 or 36 px. Don't scale icons to sizes in between.
- Colored `--ro-accent-text` when shown on display fields, `--ro-text` inline with body text. In dark mode, gear tiles may add a glow (`filter: drop-shadow(0 0 4px rgb(255 176 0 / .45))`).

### 5.2 Gear Icon Set

Production files are in [ui-assets/icons/](ui-assets/icons/). Each icon is mapped to a gear category (Requirements FR-8.2).

| Icon file | Name | Gear category |
|---|---|---|
| `handy-talkie.svg` | Handy talkie | Handheld radio |
| `mobile-rig.svg` | Mobile rig | VHF/UHF radio |
| `base-station-rig.svg` | Base station rig | HF radio |
| `vertical-antenna.svg` | Vertical antenna | Antenna |
| `yagi-antenna.svg` | Yagi antenna | Antenna (directional) |
| `mast-tripod.svg` | Mast / tripod | Antenna support |
| `coax.svg` | Coax / feedline | Cables and feedline |
| `power-supply.svg` | Power supply | Power source |
| `battery.svg` | Battery | Power source |
| `solar-panel.svg` | Solar panel | Power source |
| `generator.svg` | Generator | Power source |
| `laptop.svg` | Laptop | Computer |
| `headset.svg` | Headset | Audio accessories |
| `canopy.svg` | Pop-up canopy | Tent / shelter |
| `portable-table.svg` | Portable table | Table / chair |
| `folding-chair.svg` | Folding chair | Table / chair |
| `gmrs-repeater.svg` | GMRS repeater | GMRS repeater |
| `first-aid-kit.svg` | First aid kit | First aid kit |

### 5.3 Usage

- In React, import icons as components (e.g. with `vite-plugin-svgr`). Decorative icons next to a text label get `aria-hidden="true"`. An icon-only button gets an `aria-label` describing the action.
- New icons must follow the drawing rules in §5.1 and be added to this table.
- Planned additions: GPS/APRS tracker, lantern, and more general app icons (calendar, station, print, report, profile).

### 5.4 App Icons

General app icons, drawn by the same rules (§5.1), are in [ui-assets/icons/app/](ui-assets/icons/app/) (generated by `tools/generate_ui_assets.py`, list `APP_ICONS`), kept apart from the gear icons. In React, use `AppIcon` (`components/ui/AppIcon.tsx`).

| Icon file | Name | Used for |
|---|---|---|
| `info.svg` | About | The About key in the top bar (FR-20.6); with text beside it on wider screens, icon only (with a screen-reader name) on phones |

---

## 6. Components

![Controls, dark mode](ui-assets/reference/controls-dark.svg)

![Controls, light mode](ui-assets/reference/controls-light.svg)

### 6.1 Buttons

| Variant | Appearance | Use |
|---|---|---|
| Primary | `--ro-accent` fill, `--ro-on-accent` text | The main action on a screen (Request, Assign, Save). One per view. |
| Secondary | Transparent, 1 px `--ro-accent-text` border and text | Other actions (View docs, Print) |
| Danger | Transparent, 1 px `--ro-alert` border and text | Destructive actions (Withdraw, Delete, Archive). Always confirm. |
| Disabled | Muted fill, low-contrast text, `disabled` attribute | Unavailable actions. Show the reason nearby (e.g. "Available on event day"). |

Text is Chakra Petch 600–700, 14 px, uppercase, +0.1em spacing. Height is 44 px with 18–20 px horizontal padding and 4 px radius.

### 6.2 Softkeys

Physical-looking keys with an indicator LED and a function label (`F1`, `F2`…). They are used for primary navigation within a screen, such as the coverage screen's COVERAGE / ROSTER / GEAR / DOCS / PRINT / AAR row, and to choose the calendar view (MONTH / LIST / MINE).

- **Markup:** a `<button>` with `aria-pressed`, or a link with `aria-current="page"` when it navigates.
- **Active key:** the LED is lit (`--ro-accent-fill`, with glow in dark mode). Inactive LEDs use `--ro-off`.
- **Function labels:** decorative only. Don't bind real F1–F12 keyboard shortcuts, since browsers and assistive technology already use them.
- **Size:** at least 44 px tall; 56 px when the key shows two lines. A label that wraps grows the key instead of spilling out of it; every key in a row takes the tallest key's height, with the LED and F-label at the top and the label under it, so wrapped and single-line keys line up (NFR-1.8).
- **Section keys on a page** (profile, Events, Home, Groups): a row of key links above the content, each at its own address; the chosen part loads underneath, without its own page title.

### 6.3 Rotary Band Switch

A small knurled knob whose pointer turns to one of up to five positions, next to a vertical list of labelled options. It is in the component library but not currently used on any screen: the calendar view uses softkeys (§6.2) to match the other screens.

- The knob is decorative (`aria-hidden`). The options are real buttons in a `role="group"` with `aria-pressed`.
- Pointer angles: positions are spaced 45° apart, centered on the middle option.
- The selected option has an `--ro-lcd` fill, an `--ro-accent-fill` border and a lit LED.

### 6.4 LED Switch

An on/off toggle drawn as a sliding lit block inside a display field. Used for settings like contact sharing (FR-7.8).

- `<button role="switch" aria-checked>` with a visible `<label>`.
- On: the block is on the right, lit `--ro-accent-fill`, with glow in dark mode. Off: the block is on the left, `--ro-off`.
- The label text states what happens when the switch is on ("Share my contact info with my event team").

### 6.5 Display Fields (Inputs)

Text inputs, selects and readouts all share the "LCD window" style: `--ro-lcd` background, 1 px `--ro-line` border, and a 2 px `--ro-accent-fill` bottom border on editable fields.

- **Callsign field:** readout font, 22–24 px, uppercase, +0.12em spacing.
- **Password field** (`PasswordField`, FR-2.10): a display field with a small **Show** key inside its right end. The key is a toggle button named "Show password" with `aria-pressed`; its LED lights while the password is visible. The password is hidden again when the form is sent.
- **Labels:** always visible above the field in label style. Never use placeholder text as a label.
- **Errors:** the field border changes to `--ro-alert`, and a message appears below, linked with `aria-describedby` and announced to screen readers (TR-9.4).

### 6.6 Stepper

Minus key, readout window, plus key, used for small counts such as slots needed (FR-5.5).

- Keys are 44 × 48 px with `aria-label`s ("Fewer slots" / "More slots").
- The readout shows two digits (`03`).
- Underneath, use a native `<input type="number">` or an element with `role="spinbutton"`, so keyboard and screen readers work.

### 6.7 Status Tags

Readout font, 13–14 px, uppercase, 2 px radius, 4 × 10 px padding. Outline style for station status, filled for ASSIGNED, dashed for ARCHIVED (see §2.3).

An event's status is a disclosure button in the same tag style, with a ▾, for members who may change it (FR-4.24): it opens a small panel of the other statuses as keys, and choosing one saves it. Its name says what it does ("Planned (change the status of …)"). Everyone else sees the plain tag.

### 6.8 S-meter and Slot Meter

A row of segments, styled like a radio's signal-strength meter, showing slots filled against slots needed.

- **S-meter (event-wide):** one segment per slot in the event, with a numbered scale above and a "SLOTS FILLED 8 / 13" readout below.
- **Slot meter (one station):** one segment per slot at that station, followed by the count (`2/3`).
- Filled segments use `--ro-accent-fill`; empty segments use `--ro-off`. In tables, a fully staffed station's segments may use `--ro-ok`.
- Give the meter `role="img"` and an `aria-label` such as "8 of 13 slots filled". Always show the numeric count too.

### 6.9 VFO Knob

![VFO knob anatomy](ui-assets/reference/vfo-knob.svg)

The signature control: a large tuning dial like a transceiver's main frequency knob. In HamComms it **tunes a time cursor across event day** on the coordinator coverage screen (§7.1). It can be reused anywhere a value needs stepping through an ordered range, such as months on the calendar.

**Anatomy:** a tick ring (one tick per step, the active tick lit `--ro-ok`, every fifth tick longer), a knurled ring, a cap with a finger dimple, and an amber pointer. The ring and cap rotate with the value: angle = value × 360° ÷ number of steps.

**Interaction:**

| Input | Behavior |
|---|---|
| Mouse wheel over the knob | Wheel up = next step, wheel down = previous step. While the pointer is over the knob, the wheel turns the knob and does not scroll the page. |
| Trackpad scroll | Scroll distance builds up, and the knob moves one step per 80 px of scroll, so it doesn't jump too fast. Wheels that report scrolling in lines count 33 px per line. |
| Drag | Dragging horizontally across the knob changes the value. |
| Keyboard | The knob can be focused with Tab. Arrow keys step by one, Page Up/Down by five, Home/End jump to the first/last step. |
| Step buttons | `◀ −1H` and `+1H ▶` keys beside the knob, for touch screens and precise control. |
| Touch | Dragging works. Step buttons are the main touch method. |

**Implementation notes:**
- Underneath, use a native `<input type="range">` laid over the knob, or an element with `role="slider"` plus `aria-valuemin`, `aria-valuemax`, `aria-valuenow` and a readable `aria-valuetext` (e.g. "10:00, 6 of 11 operators on duty").
- Attach the wheel listener with `{ passive: false }` so it can call `preventDefault()`. React's `onWheel` prop is passive and can't stop the page scrolling.
- Values are clamped at both ends; the knob does not wrap around.
- Show a visible focus ring: 2 px `--ro-accent-fill`, 3 px offset.
- Always pair the knob with a readout showing the current value in words or numbers. The knob alone is not enough.
- The rotation animates over 120 ms. With `prefers-reduced-motion`, it doesn't animate.

### 6.10 Readout Panel

A display field showing a large readout value with supporting values (e.g. time cursor `10:00`, ON DUTY `6 / 11`, OPEN `5`). The large value uses Readout XL with glow in dark mode. Supporting labels use the readout font in `--ro-label`, and their values use `--ro-text`.

---

### 6.11 Panel

A panel groups information that belongs together (NFR-1.7): a section of a page, or one item in a list of separate things (an assignment, a request, an event, an invitation, a group). It is the boxed look the app already uses, for example around the Invitations page's form: the `lcd` surface (`--ro-lcd`) with a 1 px `--ro-line` outline and 4 px corners.

- Padding 20 px (16 px on phones). An optional heading in `label-caps` and an optional action (a link or key) at the top right. A section panel's heading is the section's `h2`, so the page's outline stays intact.
- Panels can nest one level: a section panel holding item panels. Inner panels use `--ro-panel` with a `--ro-line-subtle` outline, so each item stands apart from its section.
- Inputs, readouts and meters inside a panel keep their own display-field styles (§6.5, §6.10).
- In React, use `Panel` from `components/ui` rather than repeating the utilities, so every panel looks the same.

### 6.12 Maps

Maps (FR-4.25, FR-5.8) show places; they never replace the text that names them (NFR-1.10).

- **Frame:** 288 px tall (`h-72`), the full width of its panel, a 1 px `--ro-line` outline and 4 px corners on `--ro-screen` while loading. "Loading map…" while the engine loads; if the device can't draw it, a sentence saying the place can still be entered as text.
- **Base map:** Protomaps' light or dark style, following the page's theme as it changes, with the ground (`background`, `earth`) taken from `--ro-bg`. The attribution "© OpenStreetMap contributors" is always visible in the corner. Zoom keys only (no compass): maps stay north-up.
- **Markers:** round, `--ro-accent` fill with `--ro-on-accent` text in `Share Tech Mono`, showing a station number. Net Control is `--ro-ok`, ringed in `--ro-accent`. Places shown only for reference (the other stations while placing one) are smaller and faded. The point being chosen is a pin in `--ro-alert` outlined in `--ro-panel`, draggable. Markers are hidden from screen readers; the list or the latitude and longitude fields carry the same information.
- **Point picker:** a centre mark (a thin `--ro-text` cross) sits over the middle of the map, and **Use the map's centre** sets the point there, the way to choose without a pointer. Below the map: the chosen point as text in a status line, and where the page offers it, **Find the address** and then the address with **Use this address**.
- In React, use `MapPointPicker` and `PointsMap` from `components/ui`; they load the map engine (`map-engine.ts`) on demand and render nothing when maps are off.

## 7. Data Displays

### 7.1 Coordinator Coverage Screen

![Coverage screen, dark mode](ui-assets/reference/coverage-dark.svg)

![Coverage screen, light mode](ui-assets/reference/coverage-light.svg)

The main staffing screen for Administrators and Event Coordinators. It is shown inside a device bezel (`--ro-bezel` frame, `--ro-screen` inner surface). From top to bottom:

1. **Header:** event name, date, tracking method, countdown and total slots filled.
2. **Tuner row:** the time cursor readout, chips for the stations open at that time (colored by status), and a VFO knob (132 px) that moves the cursor.
3. **Scope:** one bar per hour of event day. The dashed outline is operators *needed*; the solid bar is operators *on duty*. A gap between bar and outline is a staffing shortfall. The bar under the cursor turns `--ro-ok`.
4. **Waterfall:** one row per station. Each bar runs from the station's opening to its closing time and is filled stretch by stretch by how many are on duty then (operators can work shifts): fully staffed is brightest, short is mid amber, nobody is dim. The bar's outline shows the station overall (`--ro-ok` staffed, amber short, `--ro-alert` unstaffed). Every bar is labelled with its times, the number of operators and the times still needed; the label has its own fill so it stays readable over any stretch.
5. **Softkey bar:** section navigation (§6.2).

**Shared rules:**
- The time cursor is a 2 px `--ro-ok` vertical line through both the scope and the waterfall.
- The time axis runs from 1 hour before the first station opens to 1 hour after the last station closes, labelled every 2 hours.
- The scope has `role="img"` with a text summary. The waterfall is a list whose bars are buttons (each named with the station, times, count and status) that open the station's staffing; the chips in the tuner row do the same. A table version of the same data (station, times, filled/needed) must be available, for example behind a "Show as table" toggle, so screen-reader and keyboard users get the same information.
- **On narrow screens (under 768 px):** the scope scrolls sideways in its own container, the waterfall becomes a stacked list of station cards, and the knob is replaced by step buttons (−1H, −15M, +15M, +1H).
- **Pointer:** every station that opens the staffing panel (waterfall bar, chip, card, table row) lights up under the pointer: a 2 px `--ro-accent-fill` outline and a brighter face (`brightness-125`), with the pointer cursor. A station's name beside its waterfall bar also opens it (a larger target for the pointer; the bar stays the button for the keyboard). Clicking an hour of the scope moves the time cursor to the start of that hour, with a faint `--ro-ok` highlight on the hour under the pointer; the knob and step buttons remain the keyboard way. A line under each heading says what clicking does.
- **Cursor:** moves in 15-minute steps. Selecting a station (bar, name, chip, card or table row) opens a staffing panel below the screen: the times still needed (choose one to fill it), who's on duty and when (change hours, move, remove), required gear against what was offered, and operators who could fill the chosen hours, best matches first, each with their hours cut to their availability and any warnings.

**Waterfall bar fills:** Brightness comes from an amber ramp. Text color is chosen per step so labels stay readable:

| Staffing | Dark fill | Dark text | Light fill | Light text |
|---|---|---|---|---|
| Fully staffed | ramp 100% `#FFE7A8` | `#140E00` | ramp 100% `#5C3400` | `#FFF8E8` |
| Short | ramp 55% `#C68800` | `#140E00` | ramp 45% `#E6AB3C` | `--ro-text` |
| Unstaffed | ramp 8% `#302005` | `--ro-text` | ramp 8% `#FCEDCB` | `--ro-text` |

Ramp stops: dark `#1C1407 → #5C3A00 → #B87E00 → #FFB000 → #FFE7A8`; light `#FFF8E8 → #F6D68C → #E2A028 → #A86400 → #5C3400`.

### 7.2 Tables

Tables (station lists, rosters, requests) use label-style column headers on a 1 px `--ro-line` bottom border, 12 px cell padding, and `--ro-line-subtle` row dividers. Numbers and times use the readout font. Wide tables scroll sideways inside their own container on small screens.

---

## 8. Phone Layout

| Dark | Light |
|---|---|
| ![Phone, dark mode](ui-assets/reference/phone-dark.svg) | ![Phone, light mode](ui-assets/reference/phone-light.svg) |

The operator's phone experience centers on **My Assignment**:

1. **Top bar:** one row: HAMCOMMS wordmark, then Help (Administrators) and About as icons, and the operator's callsign button at the right end. Its menu holds Profile, Manage, Administration, the theme keys and Sign out, and stays within the screen (NFR-1.9).
2. **Assignment display:** an LCD panel with the event, station number and name, open–close times (Readout XL), date, countdown, a team slot meter, and team status.
3. **Function keys:** a 2 × 2 grid of softkeys (Directions, Station docs, My team, Submit AAR), each at least 58 px tall. Submit AAR stays disabled until event day (FR-13.3), with the reason shown.
4. **Bring list:** the station's required gear (FR-6.3) as checklist rows (at least 48 px tall) with gear icons. Ticking items is a personal packing aid only.
5. **Bottom navigation:** Home, Events, Groups, Reports (Home, Events for Event Organizers; FR-22.10); Profile is in the top bar's profile menu. Manage and Administration are in the top bar's profile menu on every screen size; on desktop the side menu also has Manage or Administration, below the main items (FR-22.11). Their pages start with a "← Manage" or "← Administration" link back. Each item is at least 62 px tall. The current item has amber text, a 3 px `--ro-accent-fill` top bar, and `aria-current="page"`.

**Breakpoints** (Tailwind defaults): under 640 px is the phone layout above; 640–1023 px is a tablet layout with a two-column grid and bottom navigation; 1024 px and up is the desktop layout with a top bar and side navigation. Every layout must work at 360 px width (NFR-1.2).

---

## 9. Motion

- Keep motion short and functional: 120 ms for knob rotation, LED changes and key presses; 200 ms for panels opening.
- No decorative animation: no blinking LEDs, no animated scope. Never flash anything more than three times per second.
- Respect `prefers-reduced-motion: reduce` by turning off all transitions.

---

## 10. Accessibility Checklist

Every component and screen must pass:

- [ ] Text contrast at least 4.5:1 (3:1 for 24 px+ text and for graphics such as meter segments and focus rings), in **both** modes.
- [ ] Status shown with text, not color alone.
- [ ] Every control reachable and usable by keyboard, with a visible focus ring (2 px `--ro-accent-fill`, 3 px offset).
- [ ] Real HTML controls (`button`, `a`, `input`, `select`) or correct ARIA roles. Decorative hardware drawing (knob rings, LEDs, bezels) is `aria-hidden`.
- [ ] Icon-only buttons have an `aria-label`.
- [ ] Charts (scope, waterfall, meters) have a text summary and a table alternative.
- [ ] Touch targets at least 44 × 44 px.
- [ ] Works at 360 px width and at 200% text size.
- [ ] Passes automated axe-core checks (TR-9.2).

---

## 11. Implementation (Tailwind CSS v4)

Define the tokens once and map them into Tailwind so components can use utilities such as `bg-lcd`, `text-accent-text` and `border-line`.

```css
/* app.css */
@import "tailwindcss";

:root, [data-theme="dark"] {
  color-scheme: dark;
  --ro-bg: #0B0B0C;        --ro-panel: #141416;      --ro-lcd: #1C1407;
  --ro-screen: #120D05;    --ro-track: #1A1309;      --ro-line: #3A3122;
  --ro-line-subtle: #2E2A22;
  --ro-accent: #FFB000;    --ro-on-accent: #140E00;  --ro-accent-text: #FFB000;
  --ro-accent-fill: #FFB000;
  --ro-label: #C99A3A;     --ro-text: #F2E6CF;       --ro-text-soft: #CDBF9F;
  --ro-ok: #4FD1E8;        --ro-alert: #FF6B5B;      --ro-off: #3A3122;
  --ro-key: #1E1E21;       --ro-key-border: #34343A; --ro-key-edge: #050505;
  --ro-knob-a: #26262B;    --ro-knob-b: #141416;     --ro-bezel: #1A1A1D;
  --ro-glow-text: 0 0 10px rgb(255 176 0 / .45);
  --ro-glow-box: 0 0 8px rgb(255 176 0 / .35);
}

[data-theme="light"] {
  color-scheme: light;
  --ro-bg: #F3EFE6;        --ro-panel: #FFFFFF;      --ro-lcd: #FFF1CF;
  --ro-screen: #FFF8E8;    --ro-track: #F6EBD3;      --ro-line: #D6C8A8;
  --ro-line-subtle: #E4DAC4;
  --ro-accent: #FFB000;    --ro-on-accent: #140E00;  --ro-accent-text: #8A5200;
  --ro-accent-fill: #C47A00;
  --ro-label: #6B4E12;     --ro-text: #1C1407;       --ro-text-soft: #4A3A1C;
  --ro-ok: #00718A;        --ro-alert: #B3261E;      --ro-off: #EADDBF;
  --ro-key: #FBF8F1;       --ro-key-border: #CFC3AA; --ro-key-edge: #BDB09A;
  --ro-knob-a: #E6DFD0;    --ro-knob-b: #CFC5B0;     --ro-bezel: #E2DACB;
  --ro-glow-text: none;
  --ro-glow-box: none;
}

/* Follow the operating system when the user hasn't chosen a theme.
   Repeat the [data-theme="light"] values inside this block. */
@media (prefers-color-scheme: light) {
  :root:not([data-theme]) { /* …light values… */ }
}

@theme inline {
  --font-display: "Chakra Petch", "Arial Narrow", sans-serif;
  --font-readout: "Share Tech Mono", ui-monospace, monospace;
  --font-sans: "IBM Plex Sans", system-ui, sans-serif;

  --color-bg: var(--ro-bg);
  --color-panel: var(--ro-panel);
  --color-lcd: var(--ro-lcd);
  --color-screen: var(--ro-screen);
  --color-track: var(--ro-track);
  --color-line: var(--ro-line);
  --color-line-subtle: var(--ro-line-subtle);
  --color-accent: var(--ro-accent);
  --color-on-accent: var(--ro-on-accent);
  --color-accent-text: var(--ro-accent-text);
  --color-accent-fill: var(--ro-accent-fill);
  --color-label: var(--ro-label);
  --color-text: var(--ro-text);
  --color-text-soft: var(--ro-text-soft);
  --color-ok: var(--ro-ok);
  --color-alert: var(--ro-alert);
  --color-off: var(--ro-off);
  --color-key: var(--ro-key);
  --color-key-border: var(--ro-key-border);
  --color-key-edge: var(--ro-key-edge);
  --color-bezel: var(--ro-bezel);
}

@utility label-caps {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 0.75rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ro-label);
}

@utility readout-glow {
  text-shadow: var(--ro-glow-text);
}
```

Example: a primary button and a softkey.

```tsx
<button className="h-11 rounded px-5 bg-accent text-on-accent font-display font-bold
                   tracking-widest uppercase focus-visible:outline-2
                   focus-visible:outline-offset-3 focus-visible:outline-accent-fill">
  Request
</button>

<button aria-pressed={active}
        className="h-14 rounded border border-key-border border-b-[3px] border-b-key-edge
                   bg-key text-text px-3 flex flex-col items-start justify-center gap-1
                   active:translate-y-0.5 active:border-b">
  <span className="flex items-center gap-1.5 font-readout text-[11px] text-label">
    <span className={`size-1.5 rounded-full ${active ? 'bg-accent-fill shadow-[var(--ro-glow-box)]' : 'bg-off'}`} />
    F1
  </span>
  <span className="font-display font-semibold text-[13px] tracking-wider uppercase">Roster</span>
</button>
```

### 11.1 Component Inventory

Build these as shared React components in `apps/web/src/components/ui/`:

| Component | Section |
|---|---|
| `Button` (primary, secondary, danger) | §6.1 |
| `Softkey`, `SoftkeyBar` | §6.2 |
| `RotarySwitch` | §6.3 |
| `LedSwitch` | §6.4 |
| `DisplayField`, `CallsignInput`, `Select` | §6.5 |
| `Stepper` | §6.6 |
| `StatusTag` | §6.7 |
| `SMeter`, `SlotMeter` | §6.8 |
| `VfoKnob` | §6.9 |
| `Readout` | §6.10 |
| `CoverageScope`, `StationWaterfall` | §7.1 |
| `GearIcon` | §5 |
| `Panel` | §6.11 |

---

## 12. Reference

- **Interactive design canvas:** [HamComms Radio UI Concepts](https://claude.ai/artifact/4fB7x1TiKuE9sR7H6QWFNC). Direction D (Amber Hybrid, dark and light) is the approved design, and the VFO knob is on its own artboard. Directions A–C are earlier explorations kept for reference. The canvas is private until shared from its Share menu.
- **Reference images:** generated from the same color tokens as this guide. The SVGs name the design fonts. If those fonts aren't installed where you view the images, they show in a similar fallback font, so judge the type from §3 rather than the images.

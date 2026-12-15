# Design system: The Sounding

Depthline answers one question: can this token be sold, at the size my exposure implies, for a cost
I can accept? The interface is built around the picture that answers it.

A hydrographer sounds a seabed by measuring depth at intervals and drawing the line between them.
Depthline sounds a market the same way: it quotes a sale at several sizes and draws the execution
cost of each. **Cost is depth.** Small sales sit on a shallow shelf. Past the shelf break, cost falls
away into deep water, beyond the reader's limit. The depth profile is that cross-section, and every
other surface exists to set it up, explain it, or let you take it with you.

The source of truth is [`src/app/globals.css`](../src/app/globals.css). This document explains the
rules it encodes.

## Principles

1. **The question comes first.** The workbench opens with the question written as one sentence the
   reader edits in place: *Can $50,000 of JUP be sold into USDC for at most 5% in execution cost?*
   The answer is written back in the same terms.
2. **Every number says where it came from.** Onchain, CoinGecko, Jupiter, calculated, your input or
   unavailable. A source mark rides with each figure; nothing is shown without one.
3. **Unknown is a result, not a gap.** Untested sizes, failed quotes and missing data are drawn and
   named. The interface never fills a hole with a guess.
4. **Colour is evidence.** Magenta means hazard, green means covered, ochre means caution, and the
   blue shoal ramp means cost depth. Nothing decorative uses any of them.
5. **Quiet by default.** One filled action per view. Rules and whitespace do the grouping; cards are
   reserved for things that need attention.

## Themes

Two chart palettes, chosen the way nautical charts are: a **day chart** (cool white sheet, sea
tints) and a **night chart** (deep navy with dimmed tints, after the ECDIS night palette). The
reader picks Day, Night or System from the header. A script in `<head>` sets `data-theme` before
first paint, so there is no flash; a no-JS first paint follows `prefers-color-scheme`.

| Token | Role |
|---|---|
| `paper`, `sheet`, `sheet-2` | Page, raised sheet, inset within a sheet |
| `ink`, `ink-2`, `ink-3`, `ink-4` | Text by emphasis. `ink-4` is the faintest that still passes 4.5:1 |
| `line`, `line-2` | Hairline rules and quiet borders |
| `edge` | Form-field borders. 3:1 against `paper` and `sheet`, so a field is findable without focus |
| `sea`, `sea-hover`, `on-sea` | The one action colour and the text on it |
| `sea-ink`, `sea-wash` | Links and selection, and their tint |
| `shoal-1` … `shoal-5` | Cost depth, shallow to deep. Used only on the depth profile and its legends |
| `hazard`, `hazard-wash` | Over the limit, no route, flags. Chart magenta |
| `cover`, `cover-wash` | Within the limit, covered exposure |
| `caution`, `caution-wash` | Cautions and stale readings |
| `rfq` | The aggregated/RFQ quote lane, kept visibly separate from onchain DEX |
| `sediment`, `sediment-line` | The ground beneath the depth line |
| `focus` | Focus rings |

Tailwind's default palette is removed (`--color-*: initial`), so every colour in the product is a
token with a job.

## Type

**Archivo**, one variable family used across its width axis:

- `.title-xwide` (125%) for page titles, `.title-wide` (116%) for section titles: the voice of a
  chart title.
- Normal width for reading. Body is 15px.
- `.hydro`, italic at 94% width, for annotations on the depth profile ("Executable shelf",
  "The cliff"), the way charts letter water features.
- `.tnum` for every number that sits in a column or changes while you watch.

**Geist Mono** (`.addr`) only for things you would copy: mint addresses and formulas.

The scale steps by role (`2xs` captions to `6xl` hero), not by habit.

## Layout

- One container width, 1240px, with 1rem gutters on phones and 2rem from `sm` up.
- The workbench is a two-column grid on large screens: the question and the reading on the left,
  the dossier (onchain facts, market, holders, sources) as a 20.5rem column on the right. The
  soundings table runs full width below, because it is wide.
- On mobile everything stacks in reading order: asset, question, reading, dossier, soundings.
- Radii by role: tags are round, controls are 6–8px, sheets 12px. The depth-profile plate is square,
  because it is a chart.

## Components

| Component | File (under `src/components/`) | Notes |
|---|---|---|
| Button, ButtonLink | `ui/button.tsx` | `primary` (one per view), `secondary`, `ghost`, `danger`; sizes `sm`/`md`/`lg`. Press drops half a pixel; focus ring is never transitioned |
| Input, Select, FieldLabel, FieldHint, FieldError | `ui/field.tsx` | Errors are linked with `aria-describedby` |
| Tag, Dot | `ui/tag.tsx` | Tones `neutral`, `sea`, `cover`, `caution`, `hazard`, `rfq`. Tone is meaning |
| SourceGlyph, SourceMark | `ui/tag.tsx` | One glyph per provenance kind, with a tooltip naming the source and its freshness |
| SeverityGlyph | `ui/tag.tsx` | Flag, caution, observed. Shape differs as well as colour |
| Notice, Spinner, Kbd | `ui/notice.tsx` | A notice says what broke and what to do next. Hazard notices are `role="alert"` |
| DepthMark, Brand | `brand.tsx` | The mark is a depth line meeting a sounding |
| DepthProfile | `depth/depth-profile.tsx` | The signature chart. Full and compact sizes, keyboard-readable points |
| CoverageBar | `reading/coverage-bar.tsx` | Covered against uncovered exposure |
| SoundingsTable | `reading/soundings-table.tsx` | Every quote, sorted by size, over-limit rows tinted |
| RunBar | `reading/run-bar.tsx` | Progress held at the foot of the screen during a run, with Stop; out of flow, so nothing moves when a run starts or ends |

## The depth profile

- The x axis is sale size (log scale); the y axis is execution cost, increasing downward.
- Water above the depth line is tinted by the shoal ramp. Past the limit the water turns
  hazard-wash; below the line is sediment.
- The limit is a dashed horizontal rule labelled at its left end. Exposure and capacity are vertical
  markers.
- Each sounding is a point. The plot takes focus; arrow keys step between soundings and the
  readout states the size, cost and lane in words.
- Labels avoid each other with collision boxes and flip inward at the edges, so nothing is clipped
  on a phone.
- Annotations name the shelf and the cliff in `.hydro` italic. When the chart is narrow they
  shorten ("Past your limit").

## States

Every surface has all of its states designed, not just the happy path.

| State | Treatment |
|---|---|
| Loading | Skeletons shaped like the content they stand in for |
| Running | Run bar at the foot of the screen, soundings land on the profile and in the table as they arrive |
| Stale | When the question changes after a run, the reading is kept but marked as answering the previous question, with Run again |
| Untested | When every size passed but the exposure was never reached, the verdict says so and offers to sound up to the exposure in one click |
| Partial data | Missing inputs are listed under Sources with the reason |
| Error | A notice that names what failed and offers Retry when retrying can help |
| Invalid address | An unreadable-mint page with search, not a dead end |
| Shared link | The reading opens as it was taken, with its timestamp |
| Print | A print-only masthead with the question, verdict and disclaimer. Interactive controls are hidden |

## Motion

Motion is used only to explain a change: the depth line draws once (1.4s), each sounding lands as
its quote arrives (520ms), new sections rise into place (320ms), skeletons shimmer while loading.
State changes such as hover are 150ms. Under `prefers-reduced-motion` every animation is cut to a
single frame and the shimmer stops.

## Accessibility

- Text tokens meet 4.5:1 against `paper` and `sheet` in both themes; `ink-4` is the floor.
- Every control is reachable by keyboard with a visible focus ring. ⌘K / Ctrl-K opens search from
  any page.
- Colour is never the only signal: verdicts carry words, severities carry distinct glyphs, and
  over-limit rows carry a text tag as well as a tint.
- Live regions announce run progress, copy confirmations and errors.
- Controls are 40px tall; compact secondary actions are 32px and never packed edge to edge.

## Copy

- Write in sentences, in the reader's terms. "At least $140k sells within 5%", not
  "CAPACITY: 140000".
- Name the unknown plainly: "never tested", "no route", "unavailable".
- Never claim more than the data supports. Holder concentration is a floor, not an accusation.
- No exclamation marks, no apologies, no jargon the method page doesn't define.

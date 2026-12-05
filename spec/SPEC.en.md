# Na Batucada Score File Specification (formatVersion 1–4, catalogVersion 1–2)

> English translation of `SPEC.md` (Korean). The Korean text is normative; if they differ, the Korean wins. If this translation falls behind the Korean text, a notice appears at the top.
> Translation date: 2026-11-29.

This is the normative specification of the **score JSON files** read by Na Batucada (a rhythm practice app for iPhone and Android) and of the team repository's **download catalog (`catalog.json`)**. It is written so that a developer or AI agent who has never seen this repository can implement a program that reads these files (reader) or one that creates them (writer) from this document alone.

| Document | Role |
|---|---|
| This document | **Normative**. What a valid file is and what the reader computes |
| [score.schema.json](../schema/score.schema.json)·[catalog.schema.json](../schema/catalog.schema.json) | Structure only (fields, types, ranges). A file that passes the schema can still be rejected by the semantic rules in 7.2 |
| [Conformance suite](conformance/README.md) | Per format version: files that must be accepted, files that must be rejected, and the interpretation results computed by the app. The yardstick for judging whether an implementation is correct |
| Format contract (an internal app-repository document, not published) | App implementation history and internal boundaries (which build did what, starting when). This document takes precedence as the norm |

## 1. How to read this document

The rule keywords in this document follow RFC 2119. Read them as follows.

- **MUST / MUST NOT**: always do / never do. Violating them makes the app reject the file or play it incorrectly.
- **SHOULD / SHOULD NOT**: do / do not, unless there is a specific reason. A file that violates them is still accepted, but problems are likely (the reason is given alongside).
- **MAY**: optional; you may or may not do it.

"The app" means the released Na Batucada iPhone app and Android app together. "Verdict" means accept/reject by the app's **Import Score JSON** (receiving as a file). Scores received from the catalog follow the same rules; the differences are listed in 7.3.

App version notation: iPhone uses App Store versions (**1.0.0** = released 2026-11-21, **1.0.2** = released 2026-11-23; 1.0.1 was never released). Android has no Play release yet, and the current source supports every feature in this document, so every Android column is the **first Play release**. "The release after 1.0.2" means behavior that, at the time of writing, exists only in source and has not yet been released.

## 2. Units and basic values

- **Beat (quarter)**: all time positions and lengths use the unit **one quarter note = 1**. 6/8 and 12/8 are also counted in quarter notes (eighth note = 0.5, dotted quarter = 1.5).
- **Note position `beat`**: the number of beats counted from the **very start of the piece** (not from the start of the bar). The in-bar position p in the Nth bar (1-based) is the sum of the lengths of the preceding bars + p. For a piece whose time signature changes, add the **actual lengths** of the preceding bars (a 2/4 bar is 2, a 4/4 bar is 4).
- **BPM `bpm`**: beats per minute **in quarter notes** (40–200). 6/8 and 12/8 are also quarter-note based. In 12/8, `bpm` 180 is dotted quarter = 120, and one bar (6 quarter notes) lasts 2 seconds. The app's click and count-in read the original time signature (`notatedMeter`) and count the dotted quarter as the main beat in 6/8 and 12/8. The file value does not change.
- **Bar length**: an **integer from 2 to 12** quarter notes (`beatsPerBar`). Non-integer bars such as 7/8 (3.5) or 9/8 (4.5) cannot be represented (MUST NOT).
- **Seconds**: see 4.3 and chapter 5. The piece duration is 180 seconds or less (MUST).
- **`createdAt`**: **seconds** counted from 2001-01-01T00:00:00Z (the Apple Foundation default, not Unix time). 0 is allowed (MAY). The app replaces it with the current time on import.
- **ID**: a UUID string, `8-4-4-4-12` hexadecimal digits (case-insensitive). The app writes uppercase. Comparison ignores case.
- **Character count**: counted in user-visible characters (extended grapheme clusters). One family emoji is 1 character. Do not count UTF-16 length.
- **"Empty"**: no characters remain after trimming leading and trailing whitespace. Whitespace is U+0009–000D, U+0020, U+0085, U+00A0, U+1680, U+2000–200B, U+2028, U+2029, U+202F, U+205F, U+3000 (including U+200B zero-width space, excluding U+001C–001F).
- **JSON syntax**: UTF-8 JSON. A leading BOM and trailing commas (`[1, 2,]`) are accepted by the app (MAY). Comments (`//`), `NaN`, and single quotes are rejected. Writers write standard JSON (SHOULD — many tools do not accept trailing commas).

## 3. Versioning

There are four mutually independent things.

| Name | Where | Meaning | Supported values |
|---|---|---|---|
| `formatVersion` | Top level of the score | How music is interpreted (whole structure) | 1–4 |
| `requiredFeatures` | Top level of the score | List of feature ids that a reader must understand to read the file | Table in 3.2 |
| `ext` | 4 places in the score | New information that may be unknown (has a fallback) | Chapter 8 |
| `catalogVersion` / `scoreSchemaVersion` | Catalog | Catalog structure / `formatVersion` of the entry's file | 1–2 / 1–4 |

### 3.1 `formatVersion`

| Value | What it adds | First app that reads it |
|---|---|---|
| 1 | Hit position, velocity, accent (`tracks[].notes[]`) | iOS 1.0.0 · Android first Play release |
| 2 | Note technique `expression`, original time signature `notatedMeter` | Same |
| 3 | Per-section time signature and tempo `timingSections` | Same |
| 4 | Explicit notation `notation` (required), printed repeats `printedRepeats` | Same |

- The **minimum version** determined by the fields the file uses: 4 if `notation` is present; otherwise 3 if `timingSections` is present; otherwise 2 if any `notatedMeter` or `expression` is present; otherwise 1.
- If `formatVersion` is absent, the file is read as its minimum version (compatibility with old files). Writers write `formatVersion` (SHOULD).
- `formatVersion` is 1–4 and must be at least the minimum version (MUST). If it is 4, `notation` must be present (MUST). Using `notation` at 3 or below, `timingSections` at 2 or below, or `notatedMeter`·`expression` at 1 is rejected.
- New features are added through feature ids (3.2) or `ext` (chapter 8) without raising `formatVersion`. `formatVersion` is raised only when the whole structure changes.

### 3.2 `requiredFeatures` — required features

If there is even one unknown id, the reader **rejects the entire score** and tells the user that "an app update is required" (MUST). All 7 currently defined ids are read starting with iOS 1.0.0 and the Android first Play release.

| id | Meaning | Declaration rule |
|---|---|---|
| `notation-v1` | Explicit notation | Declare if `notation` is present; do not declare if absent (writer MUST). The app does not check this (7.4) |
| `timing-sections-v1` | Per-section time signature and tempo | Declare if `timingSections` is used (SHOULD). The app does not check this |
| `note-expression-v1` | Note technique | May be declared if `expression` is used (MAY). The app does not check it, and every released app understands it, so the result is the same whether declared or not. Newly written files need not declare it |
| `circle-x-notehead-v1` | Circled-X notehead | Declare if any `expression.head` is `circleX`; do not declare otherwise (MUST, both directions) |
| `inverted-triangle-notehead-v1` | Filled downward-triangle notehead | Same as above, for `invertedTriangle` (MUST, both directions) |
| `agogo-sound-v1` | Agogô sound | Declare if there is any part with `sound: "agogo"` (even with no notes); do not declare otherwise (MUST, both directions) |
| `printed-bar-repeats-v1` | Printed repeats | Declare if `printedRepeats` is present; do not declare otherwise (MUST, both directions) |

- The list has 16 entries or fewer, and the same id is not listed twice (MUST — file import rejects a file that lists an id twice).
- An id has the form `name-vNUMBER` (`^[a-z][a-z0-9-]*-v[0-9]+$`). When the meaning changes, do not reuse the same id; increase the number (MUST).
- A reader that sees an unknown id rejects **before reading new enum values** (SHOULD). This way the "unknown feature" message appears before a "corrupted file" error.

### 3.3 Feature classes and `ext`

New information is classified by asking: "If an old app does not know this and ignores it, does it produce a wrong sound or wrong timing?"

| Class | Meaning | Where it goes | Old app |
|---|---|---|---|
| A Ignorable | Only display or notes change | `ext` | Ignores it and plays normally |
| B Substitutable | Playing a similar value instead still works for practice (new sound, new notehead, technique sound) | Fallback from the old field or default hit + new value in `ext` | Plays the fallback value |
| C Required | Timing or positions are wrong if not understood | `requiredFeatures` | Rejects + update message |

The 7 features in 3.2 are class C. `technique-sounds-v1` (8.3.1) is class B. The only field defined as class A is the rights notice `ext.attribution` (8.6). `ext` rules are in chapter 8.

### 3.4 Catalog version

`catalogVersion` 1 holds only score entries; 2 also holds source photo/PDF entries (`kind: "source"`). An entry's `scoreSchemaVersion` is that file's `formatVersion`. New-feature editions are listed in `variants` (chapter 9). `catalogVersion` is not raised (raising it makes released apps reject the whole catalog).

## 4. Score file field dictionary

"If absent" in the tables means the meaning when the field is missing or `null`. If a required field is missing or `null`, the file is rejected. "Version" is the minimum `formatVersion` in which the field may be used, and "App" is the first app that reads it (notation as in chapter 1; Android is always the first Play release).

### 4.1 Top level

| Field | Type | Rule | If absent | Version | App |
|---|---|---|---|---|---|
| `formatVersion` | integer | 1–4, at least the minimum version (3.1) | Read as the minimum version | 1 | iOS 1.0.0 |
| `id` | UUID | Required. The app assigns a new ID on import | Reject | 1 | iOS 1.0.0 |
| `title` | string | Required, non-empty, 1–120 characters | Reject | 1 | iOS 1.0.0 |
| `bpm` | number | Required, 40–200, quarter-note based. If `timingSections` is present, equal to the first section's bpm. There is no field that holds a printed tempo marking as is (e.g. dotted quarter = 80) — convert it to quarter-note based (dotted quarter 80 in 12/8 → 120), and to keep the original marking, write it in `reviewNote` (MAY) | Reject | 1 | iOS 1.0.0 |
| `beatsPerBar` | integer | Required, 2–12. 4/4→4, 3/4→3, 2/4→2, 6/8→3, 12/8→6. If there are sections, the bar length of the first section | Reject | 1 | iOS 1.0.0 |
| `barCount` | integer | Required, 1–32. Number of bars actually played after repeats are expanded | Reject | 1 | iOS 1.0.0 |
| `tracks` | list | Required, 1–16 parts, part `id`s do not collide | Reject | 1 | iOS 1.0.0 |
| `reviewNote` | string | Required, 4000 characters or fewer (empty string allowed). A note for humans | Reject | 1 | iOS 1.0.0 |
| `isReviewed` | boolean | Required. true if a human has checked it against the source. If false, the app shows 「전사 초안」 (Transcription draft) | Reject | 1 | iOS 1.0.0 |
| `createdAt` | number | Required, seconds as in chapter 2 (from 2001) | Reject | 1 | iOS 1.0.0 |
| `isProtected` | boolean | Edit lock the app puts on catalog scores. File import ignores it. Authors do not write it (SHOULD NOT) | false | 1 | iOS 1.0.0 |
| `requiredFeatures` | list of strings | 3.2 | No required features | 1 | iOS 1.0.0 |
| `notatedMeter` | object | 4.5 | No time signature (counted as `beatsPerBar`/4, click on quarter notes) | 2 | iOS 1.0.0 |
| `timingSections` | list | 4.5 | The whole piece has one time signature and one tempo | 3 | iOS 1.0.0 |
| `notation` | object | 4.7 | No notation (the app shows a grid, or an auto-laid-out notation with the 「자동」 (Auto) label) | 4 | iOS 1.0.0 |
| `printedRepeats` | object | 4.8 | No printed repeats | 4 | iOS 1.0.0 |
| `ext` | object | Chapter 8. Top-level `ext.attribution` is the rights notice (8.6) | No extensions | 1 | The release after 1.0.2 (old apps ignore it) |

Fields the app manages on the device (`sourceFileName`·`catalogSourceIDs`·`sourceReferences`·`sourceRanges`·`collection`·`download`·`composition`·`sourceCatalogAddresses`·`publisherName`·`sharing`) are covered in 4.6.

### 4.2 Parts `tracks[]`

| Field | Type | Rule | If absent | Version | App |
|---|---|---|---|---|---|
| `id` | UUID | Required, unique among parts | Reject | 1 | iOS 1.0.0 |
| `name` | string | Required, non-empty, 1–80 characters. The instrument name written in the score (the original name even if the sound is a fallback) | Reject | 1 | iOS 1.0.0 |
| `sound` | string | Required, one of `repique`·`caixa`·`timbau`·`marcacao`·`fundo`·`agogo`. For an instrument with no sound of its own, the closest value (tamborim → `caixa`, surdo 1 → `fundo`, surdo 2 → `marcacao`). `agogo` requires declaring `agogo-sound-v1` | Reject | 1 | iOS 1.0.0 |
| `notes` | list | Required, 0 or more (a part that only rests is `[]`). Any order. 8,192 notes or fewer in the whole score | Reject | 1 | iOS 1.0.0 |
| `notationNote` | string | 500 characters or fewer. Free-form note about the part's notation | None | 1 | iOS 1.0.0 |
| `surdoVoice` | string | `first` (drum 1)·`second` (drum 2)·`bookPositions` (upper/lower notes in the method book). Changes the sound of a drum part. Use only the written value; do not guess from the name | No distinction | 1 | iOS 1.0.0 |
| `ext` | object | Chapter 8 (`ext.sound`) | None | 1 | The release after 1.0.2 |

### 4.3 Notes `tracks[].notes[]`

| Field | Type | Rule | If absent | Version | App |
|---|---|---|---|---|---|
| `id` | UUID | Required, unique **across the whole score** | Reject | 1 | iOS 1.0.0 |
| `beat` | number | Required, 0 or greater, less than the piece's total beats (chapter 2). The same value may not appear twice within one part (7.3). Precision: chapter 6 | Reject | 1 | iOS 1.0.0 |
| `velocity` | number | Required, 0–1. Convention: normal 0.75, accent 1, ghost (soft hit) 0.35. At 0 no sound is produced, but it remains a note subject to hit judgment — do not use it in place of a rest (SHOULD NOT) | Reject | 1 | iOS 1.0.0 |
| `isAccent` | boolean | Required. true if there is an accent mark (>, ^). The app switches to the accent timbre and plays the velocity as is (×1); non-accented notes are played at ×0.75 | Reject | 1 | iOS 1.0.0 |
| `expression` | object | 4.4. If any is present, the minimum version is 2 | No technique | 2 | iOS 1.0.0 |
| `ext` | object | Chapter 8 | None | 1 | The release after 1.0.2 |

Rests are not written (a position with no note is a rest). The later note of a tie is not struck again, so it is not put in `notes` (MUST NOT).

### 4.4 Technique `notes[].expression`

Write only what is written in the source (MUST NOT guess). A missing field means "not written".

| Field | Type | Rule |
|---|---|---|
| `roll` | string | `buzz` (buzz roll; z or a slash through the stem). `durationBeats` required. There must be no other note at the same position, and start + length must not exceed the position of the part's next note (or the end of the piece if it is the last) (tolerance 0.000001). Exactly touching (e.g. beat 3 + length 1 = next note at beat 4) is allowed |
| `durationBeats` | number | At least 1/64 (0.015625), at most the piece length, start + length ≤ end of piece + 0.000001 |
| `hand` | string | `right`·`left` (R/L marking) |
| `head` | string | `normal`·`cross` (X)·`doubleHead` (stacked heads; hit judgment for that part is suspended)·`circleX` (requires declaration)·`invertedTriangle` (requires declaration). Do not infer technique or timbre from the shape |
| `staffPosition` | string | `upper`·`lower`. Upper or lower line of a two-line instrument. On agogô it selects the bell (`upper`/absent = high bell, `lower` = low bell) |
| `auxiliary` | string | `beforeUnresolved`·`afterUnresolved` (small auxiliary note whose meaning could not be determined; hit judgment for that part is suspended) |
| `isGhost` | boolean | Ghost note (soft note in parentheses) |
| `sourceMark` | string | 120 characters or fewer. Description of a printed symbol whose meaning is unknown (do not invent a meaning) |
| `surdoTechnique` | string | `harmonics` (emphasize overtones)·`muffle` (emphasize the fundamental); surdo technique |
| `ext` | object | `expression.ext.head` (8.3) and `expression.ext.technique` (8.3.1) |

Every field is read from iOS 1.0.0 (only `ext` from the release after 1.0.2). An unknown enum value (e.g. a new `head`) makes released apps **fail to read the file**, so they reject it. New values are added only by the chapter 8 method.

### 4.5 Time signature `notatedMeter` and sections `timingSections`

- `notatedMeter` = `{"numerator": 1~32, "denominator": 2|4|8|16}`. `numerator × 4 ÷ denominator` must equal `beatsPerBar` (MUST). This is the originally printed time signature. Do not guess and change 3/4 into 6/8.
- `timingSections[]` = `{"startBar", "barCount", "notatedMeter", "bpm"}`. Use only when the time signature or tempo changes mid-piece (1–32 sections).
  - The first section has `startBar` 0, and each section continues directly from the end of the previous one (no gaps, no overlaps; `startBar` is a 0-based bar number).
  - The sum of section `barCount`s (each 1 or more) = top-level `barCount`.
  - Section bar length (`numerator × 4 ÷ denominator`) is an integer 2–12, and `bpm` is 40–200.
  - First section bar length = `beatsPerBar`, first section `bpm` = top-level `bpm`, and if a top-level `notatedMeter` is present, it equals the first section's time signature.

### 4.6 App-managed fields

`sourceFileName`·`catalogSourceIDs`·`sourceReferences`·`sourceRanges`·`download`·`sourceCatalogAddresses` are links to on-device source files and the catalog, and `collection` (folder)·`composition` (a chained practice arrangement)·`publisherName`·`sharing` (sender) are created by the app. External writers do not write these fields (MUST NOT). The app strips the on-device fields when exporting to a file, and discards `sourceRanges` on import. The detailed rules for these fields are outside the scope of this spec (the app may reject them if malformed).

### 4.7 Explicit notation `notation` (formatVersion 4, `notation-v1`)

Notation is **for on-screen display**. Sound and hit judgment are always based on `tracks[].notes`; notation only reads their timing. The complete structure is in the schema's `$defs.notation`.

- `notation = {"version": 1, "source": "authored"|"onsetAdapter", "parts": [...]}`. External writers use `authored` (`onsetAdapter` is the automatic layout the app attaches to old scores).
- `parts[]` = `{"trackID", "measures"}`. Number of parts = number of `tracks`, and each `trackID` pairs one-to-one with a `tracks[].id` (MUST).
- `measures[]` = `{"id", "barIndex", "meter", "bpm", "elements"}`. `meter` has the same shape as `notatedMeter`, `{"numerator", "denominator"}`. Number of measures = `barCount`; `barIndex` runs in order from 0; `meter` is that bar's time signature (equal to the value computed by 4.5); `bpm` is that bar's bpm (without sections, the same value for every bar and part; with sections, that section's bpm). At least 1 element.
- `elements[]` = `{"id", "kind": "note"|"rest", "onset", "duration", "value", "dots", ...}`.
  - `onset`·`duration` are **rationals** `{"numerator", "denominator"}` (beats counted from the start of the bar). `numerator` 0–1,000,000, `denominator` 1–65,536.
  - `onset` equals the end of the immediately preceding element (the first element is 0). The sum of element durations = bar length (including rests, MUST).
  - `duration` = note value (`value`: `whole` 4·`half` 2·`quarter` 1·`eighth` 1/2·`sixteenth` 1/4·`thirtySecond` 1/8·`sixtyFourth` 1/16) × dots (`dots` 0–2: 1, 3/2, 7/4) × tuplet ratio (`normal ÷ actual` if `tuplet` is present). Compared as reduced fractions.
  - `tuplet = {"groupID", "actual" 2~9, "normal" 1~8}` (actual ≠ normal). Elements with the same `groupID` are exactly `actual` in number, have the same note value and dots, and are contiguous.
  - `beamGroup` (UUID): elements with the same value are 2 or more contiguous elements within one bar, all eighth notes or shorter.
  - A struck note (`kind: note`, no `tieFrom`) has a `noteID` that pairs with exactly one `tracks[].notes[].id`. The difference between the notation position (bar start + `onset`) and that note's `beat` is 0.000001 or less (chapter 6).
  - A tied-to note (`tieFrom` = `id` of the preceding note element) has no `noteID` and starts immediately at the end of the preceding note. A note has only one tie.
  - Rests also write all of `id`·`kind`·`onset`·`duration`·`value`·`dots` (MUST; rests have `dots: 0`). Rests have no `noteID`·`tieFrom`·`beamGroup`. `isMeasureRest: true` is the whole-rest symbol that fills the entire bar (`onset` 0, `value: whole`, `dots` 0, no tuplet, `duration` = bar length).
  - IDs of measures, elements, and groups do not collide with each other anywhere in the score.
- Polyphony (two voices in one part) and nested tuplets are not supported.
- Complete examples: a bar with a quarter note, an eighth-note triplet, and a rest is [conformance/v4/accept/triplet-six-decimals.json](conformance/v4/accept/triplet-six-decimals.json); the basic shape is [basic.json](conformance/v4/accept/basic.json).

### 4.8 Printed repeats `printedRepeats` (formatVersion 4, `printed-bar-repeats-v1`)

Preserves the printed repeat signs and the practice plan alongside the expanded playback. Top-level `tracks`·`notation`·`barCount` are the **expanded playback order**; `printedRepeats.source` is the printed master; `marks` are the original signs; `plan` is the total practice count; and `bars`·`elements` are the visit links between expanded bars/elements and printed bars/elements. The full set of fields is in the schema's `$defs.printedRepeats`. Unknown fields or `null` are not allowed inside it (MUST NOT). Because the visit links must equal the values recomputed from the printed master and the plan, do not write them by hand; generate them with the repeat compiler in the app repository (SHOULD). Do not guess the meaning of an "X3" in the source or of a repeat sign without a count — if the meaning could not be confirmed, state that it is a practice plan with `countMeaning: "unconfirmed"`·`countBasis: "practiceArrangement"`.

### 4.9 Sharing envelope

A file the app creates with 「파일로 내보내기」 (Export file) wraps the score in an envelope: `{"format": "na-batucada.score"|"na-batucada.grid-score", "scoreSchemaVersion": 1~4, "score": {score}}`. A notation score is wrapped as `na-batucada.score` 4, and a grid score with sections or surdo voice distinctions is wrapped as `na-batucada.grid-score` 3 or 4, so that an app that does not know those fields rejects the file instead of silently discarding them. If there is an envelope, the reader reads `score`, and rejects the file if the score's `formatVersion` is greater than the envelope's `scoreSchemaVersion` (MUST). External writers may write only the score without an envelope (MAY).

## 5. Interpretation — what the reader computes

The `expected.json` of the [conformance suite](conformance/README.md) records the values below for each file (computed by the app code).

1. **Bar map**: without sections, all `barCount` bars are `beatsPerBar` beats at `bpm`. With sections, expand the sections in order. Bar start beat = sum of the lengths of the preceding bars. Total beats of the piece (`totalQuarters`) = sum of all bar lengths.
2. **Seconds**: without sections, `beat × 60 ÷ bpm`. With sections, `bar start second + (beat − bar start beat) × 60 ÷ that bar's bpm` for the bar containing the note. Bar start second is the sum of `length × 60 ÷ bpm` of the preceding bars. The piece duration (`durationSeconds`) is computed the same way. Example: 2 bars in 4/4 at 100 (4.8 s) → 1 bar in 2/4 at 80 (1.5 s) → 1 bar in 12/8 at 180 (2 s) = 8.3 s.
3. **Where the sound is placed**: the app rounds the seconds above to a 24,000 Hz sample position **once** (0.5 rounds away from zero) and places the sound there (`frame24k`). It does not round repeatedly while accumulating beats.
4. **Note order**: notes are played in `beat` order regardless of file order.
5. **Velocity and accent**: `velocity`·`isAccent` from 4.3.
6. **Actual sound, notehead, and technique.** Resolve the sound and notehead (`effectiveSound` and `effectiveHead`) using 8.3, then resolve the technique for that sound using 8.3.1. If any request was simplified, the whole score is 「단순화됨」 (Simplified) (`simplified`), and the app notifies the user in one line before playback.
7. **Notation**: display only. Not used for sound, hit judgment, or position computation.
8. **Judgment suspended**: for a part containing even one note with `head: doubleHead` or `auxiliary`, the app does not perform hit judgment for that part (it still plays the sound).

## 6. Numeric precision

- **"Same position" means exactly the same number.** Within one part, `4.333` and `4.333333` are different positions (struck twice), and `4.333333` twice is the same position (rejected). Therefore the same position is written with the same decimal representation (MUST).
- **The tolerance of 0.000001 (in quarter notes)** exists in only three places: matching a notation position to a `beat` (4.7), roll end ≤ next note, and `durationBeats` end ≤ end of piece. Everything else (position range, bar boundaries, duplicates) is compared exactly. The 0.001 the app editor uses to snap screen touches to notes is screen behavior and is unrelated to file verdicts.
- **Positions that do not divide evenly (triplets, etc.) are written with 6 or more decimal places, rounded to the nearest value (SHOULD; MUST if notation is present).** Convention: quarter-note triplet start + 0, 0.333333, 0.666667. Half-note (2-beat) triplet start + 0, 0.666667, 1.333333. The 6-digit rounding error (at most 0.0000005) is within 0.000001, but 5 digits (`5.33333`, error 0.0000033) does not match the notation onset `16/3` and is rejected (conformance case `v4/reject/triplet-five-decimals`). Full precision (`5.333333333333333`) may also be written (MAY).
- A grid score without notation is not rejected because of its number of decimal places. Note, though, that 0.001 beat is 0.6 milliseconds at bpm 100, so there is no audible difference.
- Writers that compute positions and lengths compute with rationals (fractions) and convert to decimals only once at the end (SHOULD). Notation `onset`·`duration` are written as rationals as is.

## 7. Validation rules

### 7.1 Structure (what a schema can check)

Field names, types, required-ness, value ranges, and enums are defined by [score.schema.json](../schema/score.schema.json). The schema's conditionals (`allOf`) contain the fields forbidden per format version and the declaration↔use consistency for circled X, inverted triangle, agogô, and printed repeats. The schema is made no stricter than the app — exception: if `ext` is not a `{ }` object, the schema rejects it, but the app treats that `ext` as absent and accepts the file (8.1).

### 7.2 Semantic rules (codes)

The rejection reason codes use the same names in the app's 「가져오기」 (Import) screen diagnostics, the output of the Swift validator in the app repository, and the kit's Node checker (chapter 12). The `rule` of rejection cases in the conformance suite is also this code.

| Code | Rule |
|---|---|
| `syntax` | JSON syntax (chapter 2) |
| `notObject` | The outermost value of the file is a single `{ }` score |
| `envelope` | Envelope `format`·`scoreSchemaVersion` (4.9) |
| `missing`·`type`·`uuid`·`enum`·`entry` | Required field missing / type (e.g. string `"2"` in a number field) / ID shape / disallowed value / list item is not a `{ }` object |
| `formatVersion`·`formatVersion4`·`formatVersionLow` | 1–4 / 4 but no `notation` / version lower than the fields used (3.1) |
| `featureUnknown`·`featureTooMany`·`featureDuplicate` | Unknown feature / more than 16 / same feature twice (file import only, 7.3) |
| `featureMissing`·`featureUnused` | Used but not declared / declared but not used (the 4 bidirectional ones in 3.2) |
| `title`·`bpm`·`beatsPerBar`·`barCount`·`reviewNote`·`name`·`notationNote`·`sourceMark` | Ranges in chapter 4 |
| `meterRange`·`meterMismatch` | Time signature value range / `numerator × 4 ÷ denominator ≠ beatsPerBar` |
| `timingSections` | Section rules in 4.5 |
| `duration` | Piece duration exceeds 180 seconds |
| `trackCount`·`duplicatePartID` | 1–16 parts / duplicate part id |
| `beatRange`·`velocity`·`duplicateNoteID`·`noteCount` | Position range / velocity 0–1 / duplicate note id / more than 8,192 notes |
| `duplicatePosition` | Same `beat` within one part (7.3) |
| `durationRange`·`rollDuration`·`rollOverlap` | `durationBeats` and roll rules in 4.4 |
| `notation` | Notation rules in 4.7 (part pairing, bar order/time signature/bpm, sum of note values, rational ranges, ties, tuplets, beams, position matching, ID collisions) |
| `printedRepeats` | 4.8 (printed repeats require v4 + notation, mark-to-plan pairing, count rules, printed master, visit links) |

### 7.3 Rules that differ by receiving path

Scores already in the on-device library are not rejected under the two rules below, so they do not silently disappear. When newly receiving a score, they are checked as follows. Distributed scores later spread again as files, so writers follow both rules (MUST).

| Code | File import | Receiving from the catalog |
|---|---|---|
| `duplicatePosition`: same `beat` twice within one part | Reject | Reject |
| `featureDuplicate`: same feature id declared twice | Reject | Not checked |

The released iOS app's file import has rejected duplicate positions since 1.0.0 and duplicate feature declarations since 1.0.2.

### 7.4 To make the file open in both apps

- Declare `notation-v1` only when `notation` is present, and always declare it when it is (writer MUST). Readers do not check this consistency and accept the file (MUST NOT reject), and keep the received declaration as is without correcting it — the released iOS app has accepted files this way from the start, and Android was aligned to match (2026-11-27, conformance cases `v2/accept/notation-feature-without-notation`·`v4/accept/notation-undeclared`). Files exported by both apps always follow this rule. The checker only warns (`notationFeature`) on a mismatch.
- The `requiredFeatures` of a grid score (no notation) uses only `timing-sections-v1`·`note-expression-v1`·`circle-x-notehead-v1`·`agogo-sound-v1`·`inverted-triangle-notehead-v1` (SHOULD).

## 8. Forward compatibility and extension

### 8.1 Unknown fields and `ext`

- Released apps **silently ignore unknown fields.** Consequently, a typo in a field name (`isAccented`, expression `ghost`) makes that information disappear with no error. Writers use only the field names in this document (MUST). Starting with the release after 1.0.2, the app reports ignored fields in 「가져오기 확인」 (Review import) together with similar names (it does not block the import).
- New information goes **only inside `ext`** (MUST). `ext` is a `{ }` object that may appear in only four places: top level, `tracks[]`, `notes[]`, and `expression`. Any other new field is treated as a typo.
- `ext` may be used regardless of `formatVersion` (1–4, or the field absent) and does not raise the minimum version. However, for an `ext` inside `expression`, `expression` itself requires minimum version 2 (3.1).
- If `ext` is not `{ }` (a string, number, or list), the reader does not reject the file and treats it as absent (SHOULD — if a new app rejects a file that released apps accept, that is a compatibility regression).
- Even when the reader cannot interpret `ext`, it **preserves it exactly as received in save, duplicate, and export** (SHOULD). In a file that has passed through an old app (iOS 1.0.2 or earlier), `ext` is dropped and only the fallback values remain.

### 8.2 `ext.features` — names of the features a file uses

Top-level `ext.features = [{"id": "<기능 id>", "label": {"ko": "…", "en": "…"}}]` (`<기능 id>` = feature id). It states the features this file uses (including required features) together with human-readable names. `label`'s `ko` and `en` are both optional (1–80 characters each), and since they are names shown on screen as is, write them without quotation marks or quoting brackets such as 「」 (e.g. `"쿠이카 소리"`, "cuíca sound"). Malformed items are ignored. The app (the release after 1.0.2) shows unknown ids under 「앱 업데이트」 (App update) in Settings using these names. Files that use substitutable-class features put their names here (SHOULD).

### 8.3 Fallback playback: `tracks[].ext.sound`, `expression.ext.head`

```json
{"sound": "caixa", "ext": {"sound": {"id": "cuica-v1", "fallback": ["timbau", "caixa"]}}}
```

- The old field (`sound`, `expression.head`) holds a value the old app knows (MUST; `head` may be absent). The old app ignores `ext` and plays using the old field.
- The value actually used: `id` if it is known; otherwise the first known value in `fallback`, from the front; if none, the old field's value. Values are case-sensitive. Since the old field's value is used last anyway, it need not be repeated at the end of `fallback`, and repeating it gives the same result.
- Values the app knows: for sounds, the 6 in 4.2 (+ extended sounds to be added in the future); for noteheads, the 5 in 4.4 (+ extended noteheads). There are currently no extended sounds or noteheads.
- A malformed request (not an object, `id` empty or not a string, `fallback` not a list of strings) is treated as absent. It is not rejected and does not count as simplification.
- 「단순화됨」 (Simplified) = a request with a string `id` whose actually used value is not that `id`.
- Feature declarations (3.2) apply **only to the stored old fields**. A `caixa` part that requests agogô via `ext.sound` does not declare `agogo-sound-v1`. The reader makes a playback copy with the values chosen by fallback and does not change the stored file (MUST NOT).
- If the user picks that value directly in the editor, the app removes that request from `ext`.

#### 8.3.1 Technique sounds (`expression.ext.technique`, `technique-sounds-v1`)

`tracks[].notes[].expression.ext.technique` has the same shape as `ext.sound` and `ext.head`. The `id` is a nonempty string, and `fallback` is an optional list of strings. Using `expression` requires a minimum `formatVersion` of 2.

```json
{"expression": {"ext": {"technique": {"id": "rimshot", "fallback": ["slap"]}}}}
```

| id | Applicable part sound (after resolving `ext.sound`) | Meaning |
|---|---|---|
| `rimshot` | `repique`, `caixa` | The stick hits the drumhead and rim at the same time |
| `muted` | `marcacao`, `fundo` | Strike the head while pressing it with a hand (abafado). `surdoTechnique: "muffle"` is a separate technique that emphasizes the fundamental |
| `slap` | `timbau` | Palm slap (tapa) |

Values are case-sensitive. This version defines no technique sounds for `agogo`. Use `staffPosition` to select the high or low bell.

The reader first determines the part's effective sound. It uses `id` if it knows the value and the technique applies to that sound. Otherwise, it checks `fallback` in order and uses the first value that meets both conditions. If none applies, it plays the default hit. The reader treats the entire request as absent if it is not an object, if `id` is empty or is not a string, or if `fallback` is present and is not a list of strings. In these cases it accepts the score and does not count the request as simplification.

- A well-formed request is 「단순화됨」 (Simplified) if the technique used differs from the requested `id`. Count it in the existing library indicator and one-line notice after opening.
- If the same note has `roll: "buzz"`, play the default buzz and count any well-formed technique request as simplification.
- If the effective technique is `muted`, ignore `surdoTechnique` on that note. This alone does not count as simplification. Apply `isGhost`, `velocity`, and `isAccent` to the technique sound in the usual way.
- Apply the resolved values only to the playback copy. Do not change the stored file (MUST NOT).

The app transforms the default timbre in each palette (recording comparison, synthesized percussion, and low piano) and limits the peaks. For `rimshot`, it adds a short high-frequency click that is identical for the same input and starts at the same sample as the default hit. For `muted`, it applies a fast decay. For `slap`, it uses decay and high-frequency content to make the hit shorter and brighter than the default timbau sound. No new technique recordings or downloads are needed. Both apps use the same formulas and Float operation order.

- Writers do not put `technique-sounds-v1` in `requiredFeatures` (MUST NOT). Include the entry below in top-level `ext.features` (SHOULD).
- Editors offer only techniques applicable to the part sound (MUST). When a technique is selected, write it without `fallback`, for example `{"id": "rimshot"}`, and add the top-level feature entry if absent. When resetting to the default hit, remove only `expression.ext.technique` and drop an empty `ext`. Preserve other extension data. If no notes with a technique remain, also remove the top-level feature entry.

```json
{"ext": {"features": [{"id": "technique-sounds-v1", "label": {"ko": "주법별 소리", "en": "Technique sounds"}}]}}
```

Support starts with the iOS release after 1.0.2 and Android releases that implement this feature. iOS 1.0.0 and 1.0.2 and Android releases without support still open the file. They ignore `ext` and play the default hit, with existing rolls and surdo techniques played by the old rules. List the score in the catalog after the supporting apps are released (8.5, item 4).

### 8.4 A reader that meets an unknown version or feature

- For an unknown `formatVersion`, an unknown `requiredFeatures` id, or an unknown envelope `format`, **reject and tell the user that "an app update is required"** (MUST). Do not silently play only part of it.
- **Preserve the original bytes of a rejected file unchanged** (SHOULD — the app keeps even failed JSON as is in the source archive). Do not normalize and overwrite. Do not overwrite existing valid scores or the catalog cache (MUST NOT).
- Unknown enum values are rejected as read failures by released apps (1.0.2 or earlier). Therefore new values are added only through `requiredFeatures` (required) or `ext` (substitutable).

### 8.5 When changing the spec (writers and spec authors)

1. Do not change the meaning of existing fields. Do not reuse enum values or feature ids with a different meaning (if the meaning changes, use `-v2`).
2. Consider new information starting from the weakest class, in the order A → B → C.
3. Do not ship a substitutable-class feature without a fallback value and a backward-compatible edition.
4. List a new-feature score in the catalog only after an app that reads that feature has been distributed. This includes technique sounds.
5. Raise `formatVersion` only when the whole structure changes.

### 8.6 `ext.attribution` — rights notice (2026-11-28)

Top-level `ext.attribution` is an object that records who holds the rights to this score. It is ignorable class (A), so it does not use `requiredFeatures`, and released apps ignore it together with the whole `ext` (`make compat-matrix` probe `probe/ext-attribution`).

```json
{"ext": {"attribution": {"composer": "작곡한 사람", "arranger": "편곡한 사람", "source": "출처(책·원본 악보)",
  "copyright": "© 2026 권리자", "license": "CC-BY-4.0", "url": "https://…", "note": "허락 근거 등 메모"}}}
```

(Placeholder values in the example: composer, arranger, source (book/original score), © 2026 rights holder, note such as the basis of permission.)

- All fields are optional strings. 1–200 characters after trimming leading and trailing whitespace (`url` 500 characters or fewer, `https://` only).
- `license` uses only the values below. If absent, it means "unknown".
  - Values that allow publishing: `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `permission-granted` (permission was obtained from the rights holder — write the basis in `note`, SHOULD).
  - Values that do not allow publishing: `private-use` (only within an individual or team), `all-rights-reserved` (all rights reserved).
- Writers copy the names and notices printed in the source as is and do not invent them (MUST NOT). Leave unconfirmed fields empty.
- Readers discard only malformed fields (not a string, empty string, too long, a non-`https` address, an unknown `license` value, an unknown field). They do not reject the score because of them (MUST NOT). If `attribution` is not `{ }`, it is treated as absent. Like any other `ext`, it is preserved exactly as received (8.1).
- **This notice only identifies the rights holder; it does not prove permission.** Even if `license` says it is publishable, the file does not guarantee that the statement is true (the file fingerprint SHA-256 also only shows that the bytes have not changed).
- The catalog tool (the kit's `tools/build.mjs`) shows a rights summary from this field and the `attribution` defaults in `release.json`, and uploads to the public repository only scores and sources that have a publishable `license`. The tool does not insert or modify this field in the score bytes (so the fingerprint does not change). The Node checker reports malformed fields only as a warning (`attributionIgnored`).

## 9. Catalog `catalog.json`

Structure: [catalog.schema.json](../schema/catalog.schema.json). The catalog is 1 MiB or less, with 2,000 entries or fewer.

| Field | Type | Rule | App |
|---|---|---|---|
| `catalogVersion` | integer | 1 or 2. Any other value makes the whole catalog 「앱 업데이트 필요」 (App update required) | iOS 1.0.0 |
| `entries[]` | list | Below | iOS 1.0.0 |
| `publisher` | object | Optional. `name` (required, 1–60 characters after trimming whitespace, no control characters), `homepage` (HTTPS), `markURL`+`markSHA256` (together; same origin as the catalog; PNG/JPEG of 512 KiB or less). If invalid, only that value (or the whole publisher info) is discarded and the catalog is accepted | iOS 1.0.0 |

Entries `entries[]`:

| Field | Type | Rule |
|---|---|---|
| `id` | UUID | Required, unique within the catalog. A new edition of the same piece uses the same id |
| `collection` | object | Required `{"repertoire", "version"}`, both non-empty, 1–120 characters (name of the piece collection and of the edition, for display) |
| `title` | string | Required, non-empty, 1–120 characters |
| `scoreSchemaVersion` | integer | Required, 1 or greater. For a score, that file's `formatVersion`; for a source, 1. If the app does not know the number, 「앱 업데이트 필요」 (App update required) before downloading. Reject if the downloaded file's `formatVersion` is greater than this, or if it has `timingSections` while this is less than 3 |
| `url` | string | Required, `https://`, no username/password. May be on a different host than the catalog |
| `sha256` | string | Required, 64 lowercase hexadecimal characters. Must match the downloaded bytes. If different, it is downloaded separately as a different edition |
| `kind` | string | `score` (default) or `source` (source photo/PDF, `catalogVersion` 2 only) |
| `needsReview` | boolean | Transcription draft marker |
| `sourceEntryIDs` | list of UUIDs | ids of this score's source entries, 32 or fewer, no duplicates |
| `updatedAt` | string | Optional, `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS` + `Z`/`±HH:MM`. Ignored if unreadable |
| `variants` | list | Optional, below (read from the release after 1.0.2; old apps ignore it) |

Download rules (reader MUST): the catalog address is HTTPS with no query, fragment, or user info. **Do not follow redirects.** Store the downloaded bytes only after checking their SHA-256 against `sha256`. An access key (bearer) is sent only on requests to the **same origin** as the catalog from which the key was obtained. Files are 20 MiB or less. If the catalog and the file's declarations conflict (the `scoreSchemaVersion` rule above), do not play it. The hash guarantees integrity only; it does not prove who made the file or that permission was given.

### 9.1 `variants` — choosing an edition before downloading

```json
{"id": "…", "url": "https://HOST/scores/<compat>.json", "sha256": "<compat>", "scoreSchemaVersion": 4,
 "variants": [{"requires": ["notation-v1", "new-feature-v1"], "url": "https://HOST/scores/<full>.json",
               "sha256": "<full>", "scoreSchemaVersion": 4,
               "features": [{"id": "new-feature-v1", "label": {"ko": "…", "en": "…"}}]}]}
```

- The entry itself (`url`·`sha256`·`scoreSchemaVersion`) must be a **backward-compatible edition that old apps can also open** (MUST). New-feature editions are listed in `variants`.
- Variant shape: `requires` 1–16 items (1–80 characters after trimming whitespace, no duplicates), `url` with the same rules as the entry, `sha256`, `scoreSchemaVersion` 1 or greater, optional `features` (the same name labels as 8.2). A malformed variant is ignored — **only that variant**. If it is not an array, it is treated as absent; only the first 8 items are considered. Source entries do not use variants.
- Selection: among usable variants (all `requires` known and `scoreSchemaVersion` supported), the one with the most `requires`; on a tie, the earlier one. If none, the entry itself. An entry is downloadable if the entry itself or at least one variant is usable.
- The `sha256` of the chosen file is the edition (revision); the entry id stays the same.

## 10. Implementer checklist

Reader:

- [ ] Accept BOM and trailing commas, reject comments. If there is an envelope, read `score`.
- [ ] Check `requiredFeatures` before other fields, and reject with an update message if there is an unknown id. Preserve the original bytes.
- [ ] Check all required fields, types, and ranges (chapter 4) and the semantic rules in 7.2. For file import, also check 7.3.
- [ ] Ignore unknown fields (reporting them is even better), and preserve `ext`. Do not reject even if `ext` is not `{ }`.
- [ ] Compute the bar map and seconds as in chapter 5 (each section with its own bpm; round the sample position only once).
- [ ] Resolve sound and notehead using 8.3 and technique using 8.3.1, and report 「단순화됨」 (Simplified). Do not change the stored file.
- [ ] Notation is display only; sound and hit judgment use `tracks[].notes`.
- [ ] Compare same positions exactly, and use the 0.000001 tolerance only in the three places in chapter 6.
- [ ] Catalog: HTTPS, reject redirects, hash check, same-origin key, `variants` selection.
- [ ] Accept every accept case and reject every reject case in the [conformance suite](conformance/README.md), with results identical to the interpretation in `expected.json`.

Writer:

- [ ] Write `formatVersion`, at least the minimum version matching the fields used.
- [ ] Use only the field names in this document. New information goes only in `ext`.
- [ ] Match feature declarations and use in both directions (3.2, 7.4). Do not list the same feature twice.
- [ ] Write techniques that apply to the part’s effective sound and include the name in top-level `ext.features` (8.3.1).
- [ ] All IDs are UUIDs, and note ids are all distinct across the whole score.
- [ ] No duplicate `beat` within one part. Triplets use 6 or more decimal places (mandatory if notation is present).
- [ ] Rolls have `durationBeats` and do not extend past the next note.
- [ ] Within 180 seconds of duration, 32 bars, 16 parts, and 8,192 notes.
- [ ] Do not write app-managed fields (4.6).
- [ ] Check with the kit's Node checker (chapter 12) and release only files that pass.

## 11. When giving this to an AI agent

- **What to paste**: this whole document (or at least chapters 2, 3, 4, 6, 7), 1–2 accept examples of the target format version (small ones such as `conformance/v2/accept/ai-example.json`), and 1–2 reject examples with their `rule`. When asking for notation (v4), also give 4.7 and `conformance/v4/accept/basic.json`. For technique sounds, also give 8.3.1 and the [technique sounds case](conformance/v2/accept/technique-sounds.json). This case contains test values for fallback and ignored requests. In a real score, write only techniques supported by the source.
- **What to instruct**: "Use only the field names in this spec", "Do not omit notes", "Do not invent what you do not know; write it in reviewNote", "Triplets use 6 decimal places", "Match feature declarations and use", "Before answering, check the Writer checklist in chapter 10 item by item".
- **What to have it check itself**: if the agent can run commands, have it run `node tools/validate.mjs <파일>` (`<파일>` = file; in the kit folder) and fix things until `[통과]` (pass) appears. If it cannot run commands, a human puts the resulting JSON into the checker and returns the reason lines (`… [beatRange]`) to the agent verbatim. Reason lines contain the part, bar, and rule code, so they can be fixed directly.
- **To check that interpretation is also correct**: give an accept case of the same format version, ask it to "compute the seconds of each note as in chapter 5", and compare with `seconds` in `expected.json`.
- The general-user prompt for transcribing scores from photos (v2 and v3 only) is the "prompt to paste into an AI" page of the user manual. It is a subset of this spec and states the same rules in plain language.

## 12. Conformance suite and checking tools

- **Conformance suite** [conformance/](conformance/README.md): for each of `v1/`–`v4/` and `catalog/`, `accept/`·`reject/` files and `expected.json` (rejection `rule`, interpretation results computed by the app). An implementation that matches this suite reads that format version the same way as the app. Both the iOS and Android app code are tested with this suite.
- **Node semantic checker** (`tools/validate.mjs` in the team repository's tool bundle `catalog kit`; nothing to install; Node 24+): judges score and catalog files the same way as the app's file import and shows rejection reasons as `파트·마디: 규칙 [코드]` (part·bar: rule [code]) lines. `--json` produces machine-readable output. It does not check the expansion and visit links of printed repeats or the details of app-managed fields (4.6); it only warns.
- **Swift validator** (app repository): a judge built from the same source as the app (score files are judged as in file import). Built with `make catalog-json-validator` in the app repository, it emits one line `<파일>: <이유> [코드]` (`<file>: <reason> [code]`) per failing file. It also checks the expansion and visit links of printed repeats with the app code.

## 13. Change history

| Date | What changed |
|---|---|
| 2026-11-29 | Added 8.3.1 for technique sounds (`technique-sounds-v1`, substitutable class). Added a case to conformance suite v2 and the release compatibility table |
| 2026-11-28 | Added 8.6 `ext.attribution` (rights notice, ignorable class): fields, `license` values, malformed fields are discarded rather than rejected, not proof of permission. Two cases added to conformance suite v2, probe added to the compatibility table |
| 2026-11-27 | 7.4: consistency between the `notation-v1` declaration and `notation` is a writer rule, and readers (both apps) accept without checking (Android grid import aligned to released iOS). Two cases added to the conformance suite |
| 2026-11-27 | Clarified the places the models were unsure about in the AI comprehension test (chapter 14 below): printed tempo marking, `note-expression-v1` declaration, touching rolls, notation `meter` shape and rest fields, `ext` and `formatVersion`, `ext.features` name labels, `fallback` and old field values |
| 2026-11-27 | First version. formatVersion 1–4, catalogVersion 1–2, `ext` (preservation, `features`, fallback playback), catalog `variants`, precision rules, validation rule codes, conformance suite |

## 14. AI comprehension test (2026-11-27)

Three models (Claude Haiku, Sonnet, Opus), given only this document, received the same 5 tasks, and the files they produced were scored with the app validator, the Node checker, and per-task semantic checks. Tasks: ① v2 with accents, ghost notes, a roll, hands, and agogô upper/lower ② v3 with changing time signature and tempo ③ 12/8 (dotted quarter = 80) ④ a new sound (cuíca) via `ext.sound`·`ext.features` with a fallback value ⑤ v4 explicit notation containing an eighth-note triplet and a rest.

| Model | Accepted by the app | Semantic checks |
|---|---|---|
| Haiku | 5/5 | 26/26 |
| Sonnet | 5/5 | 26/26 |
| Opus | 5/5 | 26/26 |
| GPT (`gpt-6.2-sol`, Codex CLI, 2026-11-28) | 5/5 | 26/26 |

A non-Claude model (GPT), reading only this one file (run in a folder containing no other files), produced the same result. All four models correctly wrote v1–v4 and the `ext` fallback rules from this document alone. The places the models said they were "unsure about" were added to the document, as in the first lines of the chapter 13 change history. If the spec changes substantially, rerun the same test and compare pass rates (tasks and scoring criteria are the list above and each task's expected positions and field values).


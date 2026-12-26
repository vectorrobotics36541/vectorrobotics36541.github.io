# Content checklist

Everything still needing your real information is marked in the page with
`class="todo"` — it renders in **lime with a dashed underline**, so you can spot
every one by scrolling the site.

To find them all in the code:

```bash
grep -n "todo" index.html
```

---

## 1. Hero — `index.html`, "HERO" section

| What | Current | Where |
|---|---|---|
| Season | `[SEASON]` | `.hero-stats` → third `.hstat` |

Team number (36541, counts up on load) and location (Lathrop, CA) are already real.

---

## 2. Robot — "ROBOT" section

| What | Current |
|---|---|
| Robot version | `V3` (caption under the 3D stage) |
| Drivetrain | `Mecanum [confirm]` — I assumed mecanum because the 3D model draws mecanum wheels. If you run something else, tell me and I'll rebuild the wheel geometry. |
| Chassis material | `[add material]` |
| Language | `[Java / Kotlin / Blocks]` |
| Season | `[add season]` |

Control system is set to **REV Control Hub** and status to **In active iteration**
— both carried over from your old site. Change if wrong.

### Changing the 3D robot itself

The shapes are our real V3 CAD (Onshape, "Robot Beta 1"), exported, thinned
down and packed into `assets/robot-v3.bin`. Parts nobody can see are left out.
**If the CAD changes, that file has to be exported again** — shapes can't be
edited by hand.

Everything else is in `js/webgl/geometry.js`:

- Colours and finishes — `LOOK`. These are ours, picked to suit the site; the
  part colours in Onshape are ignored
- How the robot comes apart — `GROUP`. Each line is a sub-assembly: which
  subteam tab lights it up, how far it moves, and when it appears
- Labels — the `anchors` list at the bottom; each is a point in the CAD's
  millimetres, plus its text. Read points straight off Onshape's measure tool
  (+X is the robot's **left**, Y runs front→back, Z is up)

The website differs from the CAD on purpose in a few places:

- **Right outer plate** follows CNC order #20438 (5 mm thick, 36541 reads
  correctly from outside). The one in the CAD is an older 2 mm version with
  the number backwards
- **Limelight 3A** is added on the turret plate, from the maker's CAD file
- **Surgical tubing** is added on the transfer wheels; its length is an estimate
- The two transfer shafts are centred on their wheels (they sit about 9 mm
  high in the CAD), and loose parts — game balls, stray hardware, three intake
  rollers below their shaft — are left out

The tab→part mapping is the `data-part` attribute on each `[role="tab"]` in
`index.html`, matching the `PART` list at the top of `geometry.js`.

Camera framing per chapter lives in `updateTargets()` in
`js/webgl/scene.js` — `camDist`, `explode`, `offX/offY`, `ghost`.

---

## 3. Journey — "JOURNEY" section

All three entries are placeholders:

- `[FOUNDING YEAR]` and `[school / sponsor]`
- `[ROOKIE SEASON]` — plus real results
- `[CURRENT SEASON]`

Add more entries by copying an `<article class="tl-item">` block. The timeline
spine fills automatically as you scroll, however many you add.

---

## 4. Members — "MEMBERS" section

Seven headshots from `assets/team-headshots/` are in, one card each — Vyom
(captain) first, Neal (vice captain) second, the rest alphabetical by first
name. Each card's role is still a placeholder:

```html
<div class="member-meta"><h4 class="d4">Advik</h4><span class="v todo">[ROLE]</span></div>
```

Replace `[ROLE]` with each person's actual title (e.g. "Team Captain",
"Programming Lead", "Mentor") — grep for it the same way as everything else:

```bash
grep -n "member-meta" index.html
```

Add more people by copying a whole `<article class="member">…</article>` block
and dropping a matching photo into `assets/team-headshots/`. Cards are square
(`object-fit: cover`), so a roughly centred face crops cleanly.

---

## 5. Sponsors — "SPONSORS" section

Two sponsor logos (BinaryTree, CypothiX), each linking to the sponsor's site.
To add another sponsor, add a new slot:

```html
<a class="slot" href="https://acme.example/" target="_blank" rel="noopener"><img src="assets/sponsors/acme.png" alt="Acme Robotics"></a>
```

Put logo files in `assets/sponsors/`. Slots are 16:9; light-on-dark logos
(white or transparent PNG/SVG) will look best. If a logo has dark lettering,
use `class="slot slot-light"` to put it on white.

---

## 6. Join — "JOIN" section

| What | Current |
|---|---|
| Email | `[team36541@example.com]` |
| Location | `[add your city / school]` |

**Two places to change the email**: the `.contact-line` text *and* the
`href="mailto:…"` on the "Email the team" button.

---

## 7. Outreach — "OUTREACH" section

The workshop details come from the Winter Workshop Series flyer. For a new
series, update `.facts` (grades, time, cost, registration) and the three
`.session` cards. Each card's `data-ends` is when that session finishes;
`js/sessions.js` marks it "Done" after that. No location is listed.

The two-motor demo is `js/drive.js`.

---

## 8. Social preview image (optional)

`og:image` currently points at the logo. For a proper link preview, make a
1200×630 image, save it as `assets/og.png`, and set an absolute URL:

```html
<meta property="og:image" content="https://YOURNAME.github.io/REPO/assets/og.png">
```

Open Graph images generally need an absolute URL to work on most platforms.

---

## Things I deliberately did **not** invent

I wrote no fake awards, results, dates, roster names, sponsor names, or member
roles. The mission and subteam copy is expanded from your original text;
everything factual is either real or visibly marked as a placeholder.

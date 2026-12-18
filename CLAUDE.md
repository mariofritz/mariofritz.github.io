# Mario Fritz – group website (SnT, University of Luxembourg)

A static, single-page site. No build step, no dependencies, nothing loaded from other servers.
Open `index.html` in a browser to preview. It is published with GitHub Pages at https://mariofritz.github.io/
(see "Publishing" below).

## Where things live

| What | File |
| --- | --- |
| Publications | `data/publications.js` |
| Group members and alumni | `data/people.js` |
| All other text (hero, about, open positions, research lists, contact) | `index.html` |
| Sections taken off the page for now (Teaching) | `drafts/` (not published) |
| Publication thumbnails / paper PDFs hosted here | `assets/img/pubs/`, `assets/papers/` |
| Member photos | `assets/img/people/` |
| Look (colours, fonts, spacing) | `assets/css/site.css` (variables at the top), fonts in `assets/css/fonts.css` |
| Interactive hero banner | `assets/js/banner.js` (options documented at its top) |
| Rendering of the two lists | `assets/js/site.js` |
| Data check | `tools/check.py` |
| Kept out of the published site | `.gitignore` |

`game-banner-prototype.html` is the earlier banner prototype. It is not part of the site and can be deleted.

## After every change

```
python3 tools/check.py
```

It must end with `OK: …`. It catches invalid JSON, missing fields, duplicate keys, files that are
referenced but do not exist, and file names whose upper/lower case differs from the reference (a Mac does
not care, the web server does). Then open `index.html` and look at the changed section.

## Publishing

The folder is a git repository whose `main` branch is served by GitHub Pages
(repository `mariofritz/mariofritz.github.io`). To put a change online:

```
python3 tools/check.py
git add -A
git commit -m "Add publication fritz27example"
git push
```

The page updates a minute or two after the push. Commit and push only when asked to. The empty file
`.nojekyll` tells GitHub to serve the files as they are; keep it.

## The two data files

Each file assigns one JSON value to `window.SITE_DATA.…`. Keep the first lines and the closing `;`.
The value itself must be strict JSON: double quotes, no trailing commas, no comments inside it.
The files are plain scripts rather than `.json` so that the page also works when opened straight from disk.

### Add a publication

Add one object anywhere in the list in `data/publications.js`. The page sorts by year, then type, then date,
so position in the file does not matter.

```json
{
  "key": "fritz27example",
  "type": "inproceedings",
  "title": "Title of the Paper",
  "authors": ["First Author", "Second Author", "Mario Fritz"],
  "year": 2027,
  "date": "2027-05-20",
  "venue": "IEEE Symposium on Security and Privacy (S&P)",
  "note": "oral",
  "image": "assets/img/pubs/fritz27example.png",
  "links": [
    { "label": "arXiv", "url": "https://arxiv.org/abs/0000.00000" },
    { "label": "PDF", "url": "https://arxiv.org/pdf/0000.00000" },
    { "label": "Code", "url": "https://github.com/…" }
  ]
}
```

- Required: `key` (unique; it is also the BibTeX key), `type`, `title`, `year` (a number), and `authors`
  (or `editors` for edited proceedings). Everything else is optional.
- `type` is one of `article`, `inproceedings`, `workshop`, `incollection`, `proceedings`, `techreport`,
  `phdthesis`, `mastersthesis`, `misc`. arXiv preprints are `techreport` with `"venue": "arXiv"`.
- `authors`: one full name per item, written "First Last". "Mario Fritz" is set in bold automatically.
- `date` (YYYY-MM-DD) only orders entries within a year. `note` is a short remark such as `oral` or `to appear`.
- `image`: a figure about 300 px wide, saved in `assets/img/pubs/` and named after the key. Leave the field
  out if there is no figure.
- `links`: shown as buttons in the given order. Usual labels: `arXiv`, `PDF`, `Code`, `Video`, `DOI`,
  `Project page`, `OpenReview`, `Supplement`, `Link`. To host a PDF here, put it in `assets/papers/` and use
  the relative path as the `url`.
- `extra`: further BibTeX fields as text, e.g. `{ "volume": "12", "pages": "1-10", "doi": "…" }`.
- `abstract`: optional; adds an "Abstract" button.
- When a preprint is published, update its entry (type, venue, date, links) rather than adding a second one,
  unless both should stay listed.
- The BibTeX shown on the page is generated from these fields. There is nothing else to update.

### Change group members

`data/people.js` has two lists: `groups` (current members, shown with photos in the Group section) and
`alumni` (names only, shown in the Alumni section, between Publications and Contact).

```json
{ "name": "First Last", "photo": "assets/img/people/first-last.jpg", "url": "https://…", "role": "optional line under the name" }
```

- Only `name` is required. Without `photo`, the card shows initials.
- Photos: square, about 520 × 520 px, JPEG, in `assets/img/people/`, named `first-last.jpg`.
  On a Mac: `sips -s format jpeg -Z 520 input.png --out assets/img/people/first-last.jpg` (crop to a square first).
- New member: add the object to the right group's `members`. A new group (for example "Research Engineers")
  is a new `{ "title": "…", "members": […] }` in `groups`; groups appear in file order, and empty ones are hidden.
- Someone leaves: remove them from `groups` and add `{ "name": "…", "now": "Position at Organisation" }` to the
  matching list in `alumni` (newest first). `now` is optional. Their photo file can be deleted.

## Look

The design follows the website of the University of Luxembourg (uni.lu): the typefaces Barlow and Barlow
Condensed, navy headings (`#1e3446`) on white, the university's red (`#c82a1d`) as accent, the lavender of
SnT (`#c3c5e4`) for outlines and highlighted blocks, square corners, outlined buttons. All colours are
variables at the top of `assets/css/site.css`; change them there, not in the rules below.

- The light theme is the default. The button in the header switches to a dark theme; the choice is stored in
  the visitor's browser. `index.html?theme=dark` previews it. A new colour needs a value in both theme blocks.
- The official university and SnT logos are not on the page. Add them only with files and permission from
  the university's communication department.

## The banner

The hero banner (`assets/js/banner.js`) is a small attacker–defender game, inspired by the spatial prisoner's
dilemma. It is there to make one point: collaboration stops attacks, and nothing else does.

- Attacks break out at random and keep spreading. Left alone they never end.
- The ring follows the pointer. Inside it, defenders work together with the 24 cells around them instead of
  8, and that alone beats the attack. The ring does nothing else. Keep it that way: no rule that lets an
  attack end by itself, and none that lets the ring win without collaboration.
- While no pointer is on the banner, the ring moves by itself from attack to attack.
- The ring carries no label, and the legend does the explaining.

The legend in `index.html` is two short sentences in a tight box on purpose; keep it short. Settings are
options passed to `new GameBanner(…)` in `assets/js/site.js`: `outbreaks` (how many attacks at once),
`spacing` (the time between outbreaks), `pace`
(how quickly collaboration works), `temptation`, `collaboration`, `hold`, `randomness`, …; they are
documented at the top of `banner.js`. The visitor is always the defender; `switchSides: true` brings back the
click that lets the visitor play the attacker for a few seconds.

Attacks happen on the right-hand side only and do not spread over the headline: they stay right of the
element marked `data-banner-clear` in `index.html`.

The game stays in the background: it is drawn at the strength `--banner-alpha` (top of
`assets/css/site.css`, 0.28). Lower that value to make it less prominent, raise it towards 1 for solid
colours; the legend's colour squares follow it, but stay strong enough to tell the three colours apart.

On screens up to 900 px wide (phones) the banner only plays by itself, faintly, behind the text: it does not
react to touch and the legend is hidden. The width is set in `banner.js` (`interactive`) and in the legend's
media query in `site.css`; keep the two equal.

## Other text

Edit `index.html` directly. Each section is marked with a comment (`<!-- ===== About ===== -->` and so on).
Research items are plain `<li>` elements; copy a neighbouring one.

The Teaching section is parked in `drafts/teaching.html`; the comment at its top says how to put it back.

## Things to keep

- No external fonts, scripts, trackers or embeds. Fonts are self-hosted in `assets/fonts/` (open licence).
- All paths are relative, so the site works from any folder and from `file://`.
- The banner respects the visitor's reduced-motion setting: nothing moves until the pointer does, and
  the game stands still (attacks stay where they are) a few seconds after the pointer stops. To preview the
  self-playing version on such a machine, open `index.html?motion=full`.
- The banner must not distract from the text. Two options of `new GameBanner(…)` in `site.js` set its pace:
  `speed` (rounds per second, default 5) is the tempo of the game itself, and `fade` (default 1) is how
  slowly colours come and go. Do not raise `speed` above 5: flicker over a large area is unpleasant and a
  risk for photosensitive visitors. The slow, accelerating fade-in is deliberate; keep it.
- Text taken from data files is inserted as text, never as HTML. Keep it that way in `site.js`.

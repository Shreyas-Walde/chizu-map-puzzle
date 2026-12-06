# Chizu Puzzle · 地図パズル

**Learn Japan by dragging it together, and read its names in Japanese while you do.**

Chizu Puzzle (*chizu* = map, 地図 ちず) is a free drag-and-drop map puzzle for learning Japan's
47 prefectures, its 8 regions and its islands. Every piece is written in kanji with furigana over
each character, so the geography doubles as Japanese reading practice.

![Chizu Puzzle: half-finished map of Japan with kanji and furigana labels](og-image.png)

## Three games

| Mode | What you place |
|---|---|
| **都道府県** Prefectures | All 47: across the whole country, or one region at a time (関東, 近畿 …). Region rounds zoom in, so even Osaka and Kagawa are easy to hit, on a phone too. |
| **地方** Regions | The eight regions, from 北海道 to 九州・沖縄. |
| **島** Islands | The five main islands, then 28 more, from 択捉島 to 西表島. |

## Built for learning

- **Mistakes teach you.** Drop a piece in the wrong place and the game tells you what you hit, e.g. *ちがいます — that's 神奈川県 (かながわけん)*.
- **Furigana over each kanji**: 北(ほっ)海(かい)道(どう), on pieces, map labels, capitals, seas and region names.
- **Three Japanese levels**: kanji + furigana + English, kanji + furigana, or kanji only. A harder **names-only** mode drops the shapes.
- **Facts card** for every placed piece: region, main island, prefectural capital (県庁所在地) and official island areas.
- **Read aloud** in a Japanese voice, when the device has one.
- **Results after each round**: time, mistakes, hints and accuracy, plus a *practise the ones you missed* round. Best times are saved.
- **Real geography**: drag at true map scale and line the shape up with its outline. Okinawa, Amami and Ogasawara are at their true positions, not tucked into boxes; only far-off Minami-Torishima gets an inset.

## Plays everywhere

- **Mouse or trackpad**: drag pieces; scroll or pinch to zoom; drag the map to pan.
- **Phone and tablet**: pull a piece up out of the strip. The drop point floats above your finger so you can see where it lands. Pinch to zoom.
- **Tap to place**: tap a piece, then tap its spot.
- **Keyboard**: Tab to a piece and press Enter, then Tab to an outline and press Enter. <kbd>+</kbd> <kbd>−</kbd> <kbd>0</kbd> zoom, arrow keys pan, <kbd>H</kbd> hint, <kbd>Esc</kbd> cancel.
- Progress is saved in your browser. No account, no tracking, no network requests.

## Run it locally

No build step and no dependencies. Start the dev server. It turns off browser caching, so a reload always shows your latest edits, and it prints an address your phone can use on the same Wi‑Fi:

```sh
python3 tools/serve.py
# then open http://localhost:5173
```

Opening `index.html` directly also works.

**After changing `app.js`, `style.css`, `data.js` or `geometry.js`**, bump the `?v=` version on their four tags in `index.html` (for example `?v=2026.12.07`). That way returning players' browsers fetch the new files instead of reusing old cached copies.

## Deploy

### Vercel
1. Push this folder to a GitHub repository (see below).
2. On [vercel.com](https://vercel.com) choose **Add New → Project** and import the repository.
3. Set **Framework Preset** to **Other** and leave the build command and output directory empty. Click **Deploy**.

`vercel.json` adds security headers (a strict Content-Security-Policy) and caching. `.vercelignore` keeps `tools/`, `README.md` and `LICENSE` off the live site.

**After the first deploy**, change the `og:image` line in `index.html` to an absolute URL, such as
`https://your-project.vercel.app/og-image.png`. Some sites (Facebook, LinkedIn, X) only show link previews for absolute image URLs.

### GitHub Pages
**Settings → Pages → Deploy from a branch**, then pick `main` and `/ (root)`.

### First push to GitHub

```sh
cd japan-map
git init -b main
git add .
git commit -m "Chizu Puzzle: Japan map puzzle with furigana"
git remote add origin https://github.com/<your-username>/chizu-puzzle.git
git push -u origin main
```

## Project layout

| File | What it is |
|---|---|
| `index.html`, `style.css`, `app.js` | The game: plain HTML, CSS and JavaScript, no framework |
| `data.js` | All learning content: names, furigana, capitals, regions, islands, notes. **Edit this to fix or add content** |
| `geometry.js` | Generated map outlines. Don't edit by hand |
| `tools/build-geometry.mjs` | Rebuilds `geometry.js` from `tools/geometry.source.js` (`node tools/build-geometry.mjs`) |
| `tools/serve.py` | Local dev server with caching turned off |
| `vercel.json`, `.vercelignore` | Hosting config |
| `manifest.webmanifest`, `icon*.png`, `icon.svg` | Add-to-home-screen icon and app metadata |

### Writing furigana in `data.js`

Use `|` to split a word so each kanji group gets its own reading:

```js
['Hokkaido', '北|海|道', 'ほっ|かい|どう', ...]   // → 北(ほっ)海(かい)道(どう)
```

Leave out the `|` to put one reading over the whole word, which suits names like 対馬 (つしま) whose reading doesn't split by character.

### How the map is built

`tools/build-geometry.mjs` takes the original boundary data and:
1. Simplifies the outlines from 70k to 25k points. Borders shared by two prefectures are simplified once, so neighbours never show gaps.
2. Moves Minami-Torishima (154°E) into a small inset box at the same scale. Everything else stays at its true position.
3. Finds a label spot inside each prefecture and draws the borders between regions.

The output is deterministic: running it twice gives an identical file.

## Sources and credits

- **Prefecture boundaries**: Geospatial Information Authority of Japan (国土地理院), Global Map Japan, via [dataofjapan/land](https://github.com/dataofjapan/land).
- **Island readings and areas**: Statistics Bureau of Japan, *Statistics of Japan 2026* (日本の統計), table 1-3, major islands (as of 1 July 2025).
- **Neighbouring coastlines**: [Natural Earth](https://www.naturalearthdata.com/).
- **Regions**: the common eight-region convention (八地方区分). Mie is grouped with Kinki.
- **Font**: [Manrope](https://github.com/sharanda/manrope) (SIL Open Font License). Japanese text uses the device's system font.

The Northern Territories are drawn as part of Hokkaido, as on Japanese government maps. Their info cards note that they are administered by Russia.

## License

Code: MIT (see `LICENSE`). Map data and the font keep their own terms, listed above.

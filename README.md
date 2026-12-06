# Chizu Puzzle · 地図パズル

A drag-and-drop map puzzle for learning Japan's prefectures, regions and islands, with every name written in kanji and furigana.

![Chizu Puzzle](og-image.png)

## Features

- **Three modes:** 47 prefectures (都道府県), 8 regions (地方) and 33 islands (島)
- **Region rounds** that zoom in, so small prefectures are easy to place
- **Furigana over each kanji**, with three reading levels: kanji + furigana + English, kanji + furigana, or kanji only
- **Accurate geography:** pieces are at true map scale, and Okinawa, Amami and Ogasawara are shown at their real positions
- **Feedback on mistakes**, a facts card for each placed piece, and Japanese text-to-speech
- **Round results** with time, accuracy and best times, plus a practice round for missed pieces
- **Works on desktop, tablet and phone:** mouse, touch, tap-to-place and keyboard
- **Saves progress** in the browser. No accounts, tracking or network requests

## Controls

| Input | Action |
|---|---|
| Drag a piece | Place it on the map |
| Tap a piece, then tap the map | Place without dragging |
| Scroll / pinch | Zoom |
| Drag the map | Pan |
| <kbd>+</kbd> <kbd>−</kbd> <kbd>0</kbd> | Zoom in, zoom out, reset |
| Arrow keys | Pan |
| <kbd>H</kbd> | Hint |
| <kbd>Esc</kbd> | Cancel |

## Running locally

It's a static site with no dependencies and no build step.

```sh
python3 tools/serve.py
```

Then open http://localhost:5173. You can also open `index.html` directly.

## Project structure

| Path | Description |
|---|---|
| `index.html`, `style.css`, `app.js` | Application |
| `data.js` | Names, readings, capitals, regions, islands and notes |
| `geometry.js` | Generated map outlines (do not edit by hand) |
| `tools/build-geometry.mjs` | Regenerates `geometry.js` from `tools/geometry.source.js` |
| `tools/serve.py` | Local development server with caching disabled |

Furigana in `data.js` is split per kanji with `|`:

```js
['Hokkaido', '北|海|道', 'ほっ|かい|どう']   // 北(ほっ)海(かい)道(どう)
```

## Data sources

- **Prefecture boundaries:** Geospatial Information Authority of Japan (国土地理院), Global Map Japan, via [dataofjapan/land](https://github.com/dataofjapan/land)
- **Island readings and areas:** Statistics Bureau of Japan, *Statistics of Japan 2026*, table 1-3
- **Neighbouring coastlines:** [Natural Earth](https://www.naturalearthdata.com/)
- **Font:** [Manrope](https://github.com/sharanda/manrope), SIL Open Font License

## License

The code is released under the [MIT License](LICENSE). Map data and the font are covered by their own licenses, listed above.

# Happy New Year 2027

One wish in 60 languages, typed out, gathered into a moon, and set off as fireworks 2,027 times over a city skyline. By KNC.

Plain HTML, CSS and WebGL 2. There is no build step: serve the folder with any static server.

    python3 -m http.server

| File | What it holds |
| --- | --- |
| `js/wishes.js` | the 60 wishes |
| `js/timeline.js` | timings, firework positions and colours, the code panel's lines |
| `js/scene.js` | layout and drawing |
| `js/shaders.js` | the shaders |
| `js/textures.js` | the word sheet, the 2027 numerals and the skyline |

Add `?t=12.6` to the address to freeze the show at that second.

Fonts are subsets of Noto Serif, Noto Naskh Arabic, Inter and JetBrains Mono, all under the SIL Open Font License 1.1. If you change a wish, its letters may need a new subset.

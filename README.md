# Happy New Year 2027

One wish in 60 languages, typed out by a few lines of code and gathered into a moon. Then the code leaves, the moon bursts, and 2,027 wishes go up as fireworks over a city skyline until 2027 lights up. The party after that never stops; tap the sky to add your own. By KNC.

Plain HTML, CSS and WebGL 2. There is no build step: serve the folder with any static server.

    python3 -m http.server

| File | What it holds |
| --- | --- |
| `js/wishes.js` | the 60 wishes |
| `js/timeline.js` | timings (`T`), firework positions and colours (`BURSTS`, `SHELLS`), the code panel's lines (`CODE`) |
| `js/scene.js` | layout and drawing |
| `js/shaders.js` | the shaders |
| `js/textures.js` | the word sheet, the "Happy New Year" and 2027 lettering, the skyline |
| `js/zoom.js` | pinch, double-tap, scroll and drag |

Add `?t=9.2` to the address to freeze the show at that second.

Fonts are subsets of Noto Serif, Noto Naskh Arabic, Inter and JetBrains Mono, all under the SIL Open Font License 1.1. If you change a wish, its letters may need a new subset.

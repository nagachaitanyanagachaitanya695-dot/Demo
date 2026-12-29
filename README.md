# Happy New Year 2027

One wish in 60 languages, typed out by a few lines of code and gathered into a moon. Then the code leaves, the moon bursts, and 2,027 wishes go up as fireworks over a city skyline until 2027 lights up. The party after that never stops; tap the sky to add your own. By KNC.

HTML, CSS and WebGL 2, bundled by esbuild. Node 22 or newer.

    npm install
    npm run dev        # builds, then serves http://localhost:4173 with the same headers as the live site

| File | What it holds |
| --- | --- |
| `js/wishes.js` | the 60 wishes |
| `js/timeline.js` | timings (`T`), firework positions and colours (`BURSTS`, `SHELLS`), the code panel's lines (`CODE`) |
| `js/scene.js` | layout and drawing |
| `js/shaders.js` | the shaders |
| `js/textures.js` | the word sheet, the "Happy New Year" and 2027 lettering, the skyline |
| `js/zoom.js` | pinch, double-tap, scroll and drag |
| `js/harbor.js`, `js/harbor-shaders.js`, `assets/harbor*.webp` | the next look, only loaded by `?look=new`; the city is rendered in Blender by `tools/city.py` |
| `js/words.js`, `assets/words.webp` | the 60 wishes as one picture, made by `tools/words.html` |
| `build.js`, `vercel.json` | the build; security headers and caching |
| `api/`, `server/` | visit counter, health check, admin sign-in and SQL; database pool, retries, migrations |
| `admin/` | the admin page |
| `migrations/` | one numbered SQL file per database change, run once each when the live site is built |

Add `?t=9.2` to the address to freeze the show at that second.

Fonts are subsets of Noto Serif, Noto Naskh Arabic, Inter and JetBrains Mono, all under the SIL Open Font License 1.1. If you change a wish, its letters may need a new subset in `tools/fonts`, and `tools/words.html` has to draw the picture again.

## Settings

The show needs none of these. They are environment variables in Vercel.

| Name | What it does |
| --- | --- |
| `DATABASE_URL` | Postgres, the pooled address. Turns on the visit counter and the admin SQL |
| `DATABASE_URL_UNPOOLED` | the direct address, used for migrations |
| `DATABASE_REPLICA_URL` | a read replica. Admin queries and health checks use it when it is there |
| `ADMIN_PATH` | where the admin page lives. Without it the page is not built |
| `ADMIN_USER`, `ADMIN_HASH`, `SESSION_SECRET` | admin sign-in. Make a hash with `node -e "import('./server/auth.js').then(async a => console.log(await a.hash('new password')))"` |

## Tests

    TEST_DATABASE_URL=postgres://… npm test       # a throwaway database: it is emptied
    TEST_DATABASE_URL=postgres://… npm run load   # how many people this code can take, on this computer

# Cosmic Sorry

**I am sorry my Sweetheart**

A heart-shaped nebula made from 23,400 phrases. Each of the 117 language entries appears 200 times along curved strands of text.

![A pink, violet and blue heart woven from apologies](preview.png)

## Explore

The 35-second intro gathers the phrases into a heart, lights the center, opens the nebula and highlights five languages before the final message. Use **skip intro** to explore immediately or **replay** to see the sequence again.

Drag to orbit and scroll or pinch to zoom. Select a phrase to read it or use the search bar to find a language or phrase. **overview** or Esc returns to the full heart.

Press / to search, + or − to zoom, Space to pause motion and F for fullscreen. The opening view respects reduced motion settings.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
npm run dev
```

- `npm test` checks the language counts, generated geometry and camera path.
- `npm run portable` creates a self-contained file at `out/Cosmic-Sorry.html`. Open it in a browser without a server.
- `npm run build` creates a static site in `dist/`. Run `npm run preview` to check the build locally.
- `npm run stills` uses local Chrome or Edge on Windows to capture portrait frames. `npm run render` also needs FFmpeg on the system path to export an MP4.

## Personalize

The opening message is in [index.html](index.html). The [language list](src/cosmic/data/languages.ts) includes regional and writing-system variants from the original project. Some translations use equivalents such as “Forgive me, my love.” Wording and gender can vary by speaker and recipient. Review any personal phrasing with a fluent speaker. If changing Chinese, Japanese or Korean text, update the matching font subsets in [fonts.css](src/fonts.css).

The scene uses Three.js, a shared texture atlas and instanced geometry. The [geometry generator](src/cosmic/graphics/cosmicGeometry.ts) defines the colors, contours and number of copies. A canvas fallback preserves the text and camera controls on devices without WebGL 2.

Adapted from [Cosmic Love by arupb4531](https://github.com/arupb4531/Cosmic-Love) under the [MIT license](LICENSE). Cormorant Garamond, Space Grotesk, JetBrains Mono and Noto fonts are bundled via Fontsource under the SIL Open Font License.

# Self-hosted webfonts

`switzer/` holds Switzer, used as the body and heading face.

- Source: https://www.fontshare.com/fonts/switzer (Indian Type Foundry)
- License: ITF Free Font License — free for personal and commercial use, self-hosting permitted.
- Files are the variable cuts (`100 900` normal + italic) so the in-between weights used
  across the app (550, 650, 720, 750) render at their real values instead of snapping to 700.
- Loaded through `next/font/local` in `app/layout.tsx` as `--font-switzer`; the emitted
  woff2 files live under `/_next/static/media`, so the CSP rule `font-src 'self' data:` holds.

Switzer is a stand-in for ABC Diatype (Dinamo), which is a commercial license and is not
bundled here. The serif accent uses Instrument Serif from Google Fonts via `next/font/google`.

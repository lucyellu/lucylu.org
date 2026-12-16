# Notes for coding agents

The README describes the site. Two tasks have their own rules:

- **Adding a word to Lucy's words list** (`/words/`): edit `words/words.json` only, following `words/AGENTS.md`, then run `python tools/words-check.py --fix`.
- **After changing any `.css` or `.js` file:** run `node tools/asset-versions.mjs` so every page loads the new version (it rewrites the `?v=` values; never edit them by hand). CI fails if you forget.

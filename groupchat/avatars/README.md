Drop profile pictures here (square PNG/JPG/SVG/WebP, ~128px+ is plenty), then point each member
at one in `config/models.json`:

    { "id": "claude", ..., "avatar": "avatars/claude.png" }

A URL works too. Members without an avatar show a colored initial. The hosted build copies this folder.

Bundled model and lab logos live in `logos/` (`logos/index.json` lists them for the in-app avatar picker and the one-click "use lab logos" toggle in the member list).

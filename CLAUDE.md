# Board Games (Undaunted Normandy online)

Two-player online Undaunted: Normandy for Riley and a friend. Static site on Netlify (project `riley-board-games`), game server and database on Supabase (project `Board Games`, ref `outtdkwpxnxjjobptxxa`).

## Layout
- `site/` is the whole website: plain HTML, CSS and ES modules, no build step. `site/engine.js` is the rules engine.
- `supabase/functions/game/` is the server function. Its `engine.js` must be an exact copy of `site/engine.js`.
- `supabase/schema.sql` is the database schema. `game_state` holds secret state (deck order) and has no read policy on purpose.

## Workflow (Netlify credits are limited: Free plan)
- Work on the `dev` branch. Pushing `dev` builds the free branch preview at https://dev--riley-board-games.netlify.app
- Only merge `dev` into `main` when Riley explicitly says to. Each production deploy costs about 15 credits, so batch changes.
- Never start Netlify Agent Runner runs; they spend AI credits.
- Server: the live site calls the `game` function. The dev preview calls whatever `DEV_FUNCTION` in `site/config.js` names. When changing rules or server code, deploy it as `game-dev`, set `DEV_FUNCTION = 'game-dev'` on dev, and deploy to `game` only when merging to main. Database changes must work for both.
- No em dashes or quotation marks in user-facing text Riley asked for.

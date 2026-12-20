# H4LO

The halo marketplace for robots to move like humans. People record moves, robots and AI agents license them in SOL, and the market reads every listing and every licence back from Solana.

H4LO never holds SOL or keys and takes nothing from a sale. A licence is one transaction: the SOL goes from the buyer to the seller with the licence memo inside it.

## How it works

- **A move** is either a recorded run of the in-browser robot arm (the task seed plus every command, 60 a second: `vx, vy, vz, grip`) or a link to a video of someone's hands doing a task, with a title and a price.
- **Recording**: the sim on the page (`assets/js/teach.js`, `core.js`) saves finished runs on the device and checks them by replay. Checked human runs of 1.2 to 30 seconds get a Sell button. Scripted runs from the coded teacher can't be sold.
- **Listing** a recorded move: the run is delta-packed and base64url-encoded, split into memos of up to 470 characters (at most 16), and posted with the listing memo last. Every post is a memo `h4lo:{...}` plus a 0-SOL transfer to the tag `VWtDgDRHhW5aXwCdWGpPQyY7mLiqVnJGjoTJobfzNtt` (a program address, seeds `"h4lo moves v1"` under the Memo program, so no key exists for it). No database.
- **Checks**: the server replays a run before building the listing, and again every time it reads a move back from the chain (`api/core.cjs` is a CommonJS copy of `core.js`). A move must finish its task, stay under the arm's top speed and last 1.2 to 30 seconds, or it is not shown. Videos can't be replayed and are shown as videos.
- **Licence**: `kind: "buy"` builds one transaction with the exact price paid to the seller and the licence memo. The relay (`a=send`) accepts only ComputeBudget, System and Memo instructions, the tag transfer, and for a licence exactly one payment from the signer to the seller for the exact price. A seller can't license their own move and a wallet licenses a move once.
- **Take down**: a cancel memo from the wallet that listed the move. Paid licences stay on-chain.
- **$H4LO**: set the mint in `api/h4lo-config.json` (`ca`) and in `window.H4LO_CONFIG` in `index.html`. Then selling needs `holdMin` (1,000,000) $H4LO in the seller's wallet, and holders' listings sit at the top. Buying needs no token.

## API (`/api/h4lo`)

| Call | What it does |
|---|---|
| `GET ?a=board` | Every move for sale with its decoded trace, every licence, top movers, totals |
| `GET ?a=move&id=<listing signature>` | One move as `h4lo-move-v1` JSON: seed, fps, fields, acts, licences |
| `GET ?a=wallet&addr=<wallet>` | SOL balance and holder status |
| `GET ?a=stats` | Totals only |
| `POST ?a=build` | Unsigned transactions: `{wallet, kind: "sim", run: {seed, acts}, price}`, `{wallet, kind: "video", url, title, price}`, `{wallet, kind: "buy", ref}`, `{wallet, kind: "cancel", ref}` |
| `POST ?a=send` | Relays signed transactions: `{tx}` or `{txs}`; data memos are confirmed before the listing |

## Files

- `index.html`, `assets/h4lo.css`, `assets/js/app.js` (page, nav, chat fallback), `hero.js` (first screen), `loop.js`, `teach.js` + `core.js` + `worker.js` + `robot3d.js` (sim, check, training, test), `market.js` (market, wallet, selling, licensing, API section)
- `api/h4lo.js` (market API), `api/core.cjs` (server copy of the sim), `api/ask.js` (Ask H4LO through the Vercel AI Gateway; the page answers from its own facts if the model can't be reached)
- `assets/js/web3.min.js` is loaded only when a wallet signs

## Deploy

Static files plus two Vercel functions (Node 22). `vercel.json` gives `api/h4lo.js` 30 seconds. Ask H4LO uses the project's OIDC token with AI Gateway (or `AI_GATEWAY_API_KEY`).

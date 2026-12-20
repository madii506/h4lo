# H4LO

The halo marketplace for pump.fun creator fees. Creators list pieces of their coin's creator fees, buyers make offers in SOL, and the board reads every post and every finished deal from the chain.

H4LO is a board, not a middleman: it never holds SOL, fees or keys, and it charges nothing. Deals settle between the two wallets with pump.fun's own creator fee sharing.

## How it works

- **A piece** is 20% of a coin's creator fees. Listings and offers are for 1 to 5 pieces, priced in SOL.
- **A post** (listing, offer or take-down) is a Solana transaction the visitor's wallet signs: one memo `h4lo:{...}` plus a 0-SOL transfer to the board's tag address `5AZRpnVhBvUDnYshqLKHFgrArLAq89DpJvSVrZNTmLTb`. The tag is a program address (seeds `"h4lo board v1"` under the Memo program), so no key exists for it. The board is rebuilt from the tag's transactions: no database.
- **Checks before a post shows** (`api/h4lo.js`, decoded with `@pump-fun/pump-sdk` 4.3.1):
  - a listing must be signed by the wallet that controls the coin's creator fees right now: the coin creator (no split yet) or the fee-sharing admin (split still open);
  - coins whose split is locked, cashback coins and holder-reward coins can't be listed or offered on;
  - the relay (`a=send`) only forwards H4LO posts: compute budget, the tag transfer and one valid memo.
- **Settling:** the creator sets pump.fun creator fee sharing to give the buyer's wallet the agreed share. pump.fun allows that split to be written once; then it is locked and the creator can't change it (pump.fun's team can still step in on a community takeover). Payouts are permissionless.
- **A done deal:** when a coin's split is locked and holds a wallet other than the creator, the coin moves to Haloed, and offers from wallets in the split are marked as the winners.
- **Coin numbers:** market cap and 24h volume from Jupiter; the creator fee rate from pump.fun's fee schedule on chain (by market cap, or the coin's own configured rate); the daily estimate is 24h volume × that rate; unclaimed fees are shown per coin once sharing is on.
- **$H4LO:** posts from wallets holding `holdMin` (1,000,000) $H4LO wear a halo badge and sit at the top of the board.

## Run it locally

```
cd h4lo-site
python3 -m http.server 8080
```

Open http://localhost:8080. The page, the 3D hero, the deal story, the halo and the calculator run as they are. The board, the coin check and posting need the API, so they come alive on Vercel (or with `vercel dev`).

URL switches: `?intro` replays the opening, `?nointro` skips it.

## Deploy (Vercel)

1. Put the folder in a GitHub repo (root = this folder, `api/` included, `node_modules` not needed).
2. vercel.com/new → import the repo → Framework: Other, no build command → Deploy. Node 22 and the dependencies come from `package.json`.
3. Recommended: add an `RPC_URL` environment variable with a keyed Solana RPC (Helius, Triton, QuickNode). The board works on the public RPC, but a keyed one is faster and isn't rate limited.
4. Ask H4LO (`api/ask.js`) uses Vercel AI Gateway with the project's own OIDC token, so there is no key to paste. If the Gateway is off for your team, turn it on under the project's AI Gateway tab. Until it answers, the chat replies from the facts on the page.
5. After the first deploy, set `og:image` and `twitter:image` in `index.html` to the absolute URL (`https://<your-domain>/og.png`).

H4LO has no wallet of its own, so there is nothing to fund.

## Launch settings

In `index.html`:

```js
window.H4LO_CONFIG = {
  ca: '',   // $H4LO mint: shows Buy (Jupiter), Chart (Dexscreener), Copy CA, the market numbers and the chart
  x: ''     // https://x.com/yourhandle: shows the X button
};
```

In `api/h4lo-config.json` (or the env vars `H4LO_CA` / `H4LO_HOLD_MIN`):

```json
{ "ca": "", "holdMin": 1000000 }
```

Set the same mint in both places to switch on the halo badge. Empty values hide those parts; nothing fake is shown in their place.

## API

`GET /api/h4lo?a=board` · `a=coin&mint=` · `a=trending` · `a=wallet&addr=` · `a=stats`
`POST /api/h4lo?a=build` `{wallet, kind: list|offer|cancel, mint, pieces, price, x, tg, note, ref}` returns an unsigned transaction · `POST a=send` `{tx}` relays a signed post.

## Files

```
index.html            page and copy
assets/h4lo.css       styles
assets/js/app.js      nav, rail, reveals, motion, live SOL, $H4LO, Ask H4LO
assets/js/market.js   the board, coin check, halo, calculator, wallet posting
assets/js/loop.js     the pinned "from listing to halo" story
assets/js/hero.js     the cinematic 3D hero (with robot3d.js and core.js)
assets/js/web3.min.js @solana/web3.js for signing, loaded only when posting
assets/js/three/      three.js r180 (self-hosted)
api/h4lo.js           the board API (pump.fun accounts, posts, build, send)
api/h4lo-config.json  $H4LO mint and badge threshold
api/ask.js            Ask H4LO (Vercel AI Gateway)
vercel.json, package.json, package-lock.json
favicon.svg, favicon-32.png, apple-touch-icon.png, icon-512.png (transparent), og.png
```

## Sources

- pump.fun creator fee sharing (instructions, up to 10 shareholders, one update then locked, permissionless distribution): https://github.com/pump-fun/pump-public-docs/blob/main/docs/instructions/CREATOR_FEE_SHARING.md
- pump.fun SDK used for every decode and fee rate: https://www.npmjs.com/package/@pump-fun/pump-sdk (4.3.1)

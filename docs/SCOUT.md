# Scout search engine

Scout searches 12 Lithuanian retail sources for a drink and reports their
current offers with price, volume, stock evidence and fulfilment rules. It
was ported from the standalone [boozer-scout](https://github.com/fgolos/boozer-scout)
application at `10a68ebeed755b0ede4e583ade8a656f42f1bcd2` (Issue #46, part of
#45). The standalone application remains deployed and unchanged until the
migration is accepted.

This module provides the server-side engine, an owner-only streaming search
API, manual source-health checks and the Boozer [Scout screen](#scout-screen)
(#47). The read-only MCP tools `search_offers` and `calculate_order_cost`
(#48, [MCP tools](#mcp-tools)) call the same service directly.

## Architecture and boundaries

```
lib/scout/
  service.ts        search orchestration, request validation, stream and one-shot APIs
  cache.ts          Cache interface and per-instance FileCache
  match.ts          query parsing, whole-token name matching, store search terms
  normalize.ts      volume, price and text normalisation
  scoring.ts        ranking, price per litre, shelf-price estimates
  stores.ts         retailer identities and shipping, pickup and shelf policies
  fulfilment.ts     courier fees, pickup points and one-store order routes
  order-cost.ts     deterministic cents-based cost of a proposed multi-retailer plan
  types.ts          Offer, SourceResult and stream event types
  sources/          one adapter per source; shared HTTP, proxy and error classification in http.ts
  health/           live control catalogue evaluation, report writing and sanitisation
app/api/scout/search/route.ts   owner-gated NDJSON adapter around streamScoutSearch
app/scout/                      the Scout screen (client components)
lib/scout-ui/                   browser-side stream client, preferences, offer display, purchase matching, Wishlist prefill
lib/actions/scout.ts            server action: latest paid prices for purchase comparison
lib/mcp/scout-tools.ts          MCP search_offers and calculate_order_cost (read-only)
```

- `lib/scout` is self-contained: besides relative imports it imports only
  Node built-ins, `cheerio` (with its `domhandler` types) and
  `socks-proxy-agent`. It never imports Next.js, React, `@/` modules, Neon
  or Boozer's purchase, item, store or Wishlist code. A test enforces this.
  The route and `lib/mcp/scout-tools.ts` are the only importers of the networked
  modules (`service`, `sources`, `cache`, `health`). The Scout screen may import only the pure
  modules (`match`, `normalize`, `scoring`, `stores`, `fulfilment`, `order-cost`, `types`),
  so ranking, matching and fulfilment run on the same code in the browser.
- Scout stores are retailer policies, not rows in Boozer's `stores` table.
- Routine searches never write to Neon. The route's only database access is
  its owner check. The screen's purchase comparison reads the owner's own
  items and purchases once per search (see [Scout screen](#scout-screen)).
- Parser and network dependencies (`cheerio`, `socks-proxy-agent`, `node:https`,
  `node:fs`) are server-only. The route runs on the Node.js runtime.

### Service API

Future consumers call the service directly; there is no internal HTTP
client.

- `parseScoutSearchParams(params)`: validates URL parameters into a
  `ScoutSearchRequest { query, sourceIds?, refresh? }`. Throws
  `ScoutRequestError` (HTTP 400) for invalid input before any retailer is
  contacted.
- `streamScoutSearch(request, deps?)`: an async generator yielding a `start`
  event, one `source` event per source as it completes, then `done`. Used by
  the route; intended for the PWA.
- `searchScout(request, rankOptions?, deps?)`: waits for every source and
  returns `{ query, sources, ranked }`. Used by `search_offers`.
- `purchaseOptionCards(offers, parsedQuery, options, sizes)` in `scoring.ts`:
  the Scout screen's card pipeline (rank without a size filter, combine shelf
  estimates with online twins, then filter sizes). `search_offers` uses it, so
  both consumers rank and group identically.
- `rankForQuery(query, offers, options?)` in `scoring.ts`: ranks offers
  server-side. `RankOptions` are `includeShipping` (default `false`),
  `sizeFilter` (litres, default `[]` = any), `sort` (default `perL`) and
  `city` (default `Vilnius`). Callers must supply the pickup city explicitly
  when it is not Vilnius.

`deps` (`sources`, `cache`, `ttlMs`) exists for tests; production callers use
the live registry and the shared file cache.

## Sources

| ID | Source | Network path | Notes |
| --- | --- | --- | --- |
| `pricelio` | Pricelio (Maxima, Iki, …) | Proxy, then direct | Cloudflare blocks datacenter IPs. Requests `country=LT`, and withholds responses that are not demonstrably Lithuanian (see [Pricelio market](#pricelio-market)). Stock is inferred. |
| `rimi` | Rimi | Direct | |
| `drinkas` | Drinkas | Direct | |
| `gerimas` | Gėrimas.lt | Direct | |
| `anereta` | Anereta | Direct | WooCommerce Store API. |
| `bottlery` | Bottlery | Proxy, then direct | WooCommerce; Cloudflare blocks datacenter IPs. |
| `balticxl` | Baltic XL | Direct | |
| `amberdrinks` | Amber Drinks | Direct | Needs User-Agent `price-check/1.0` (bot protection challenges browser-like agents). Prices are walk-in shelf prices; stock is inferred. Redirects are followed manually, only over HTTPS within `amberdrinks.lt`/`www.amberdrinks.lt` and at most 5 times. A search redirected to another site (the shop redirects `jameson` to bennet.lt) is not followed; it returns no offers with an incomplete warning. |
| `prike` | Prike | Proxy, then direct | Behind Cloudflare like Bottlery; routed through the proxy defensively because datacenter blocking is unconfirmed. |
| `winemaker` | Wine Maker | Direct | WooCommerce Store API. |
| `smartakcija` | SmartAkcija | Proxy, then direct | Returns 403 to direct Vercel requests. 20 s timeout, 1.5 s request pacing, at most 4 product pages; more matching products mark the result incomplete with a warning. Only online listings from the approved retailers Vynoteka and ePROMO are kept; ePROMO prices become Promo Cash&Carry walk-in shelf estimates. Stale offers are dropped on cache hits. |
| `vynomeka` | Vynomeka | Direct | Split euro/cent prices. Reads at most 4 × 32 listings and warns about truncated, failed or repeated pages. Vynomeka is not Vynoteka: Vynoteka offers arrive only through SmartAkcija and `vynoteka` is not a source ID. |

Four adapters use the proxy path ("Proxy, then direct"): Pricelio, Bottlery
and SmartAkcija need it because they block datacenter IPs, and Prike uses it
defensively. When `SCOUT_SOCKS_USER` and `SCOUT_SOCKS_PASS` are set, their
requests go through the residential SOCKS5 proxy, retry directly if the
proxy fails, and report that fallback as a source warning. Without proxy
credentials every request goes direct, which works from a local workstation
but not from Vercel for the three blocking sources. The other eight adapters
always go direct. Sources run in parallel with a 10 s default timeout.

### Pricelio market

Pricelio serves several national catalogues from one API. Without a
`country` parameter it picks the catalogue from the caller's IP, so requests
through the Swedish proxy exit returned the Swedish catalogue (Coop, Mathem,
prices in `kr`) or nothing on DEV, while local direct runs from Lithuania
looked fine. The website's own frontend sends `country=LT`, and with it an
LT caller can switch to any market, so the adapter now always requests
`https://pricelio.app/api/search?q=…&country=LT`. The proxy and its direct
fallback use the same URL. The Pricelio `cacheVersion` is 2, which drops
entries cached from whichever market the caller's IP selected.

Rows carry no market field, so `extractPricelio` validates each response
as a whole before any filtering, including the Rimi online exclusion:

1. An empty response is a successful empty result, without a warning.
2. A `unitLabel` whose currency is not `€` (`kr/L`, `zł/kg`, …), or a chain
   with a Latvian or Estonian suffix (`Maxima LV`, `Rimi EE`), is positive
   foreign evidence: the whole response is withheld with "Pricelio returned
   a non-Lithuanian catalogue", even if it also contains Lithuanian chains.
   Missing labels are not evidence either way; `€/L` and `€/kg` are euro.
3. Otherwise at least one chain must exactly match `LT_MARKET_INDICATORS`
   after trimming, lowercasing and Unicode normalisation. If none does, the
   response is withheld with "Pricelio catalogue could not be verified as
   Lithuanian". Greek responses (euro, Masoutis, Bazaar) and Swedish
   Lidl-only responses end here.
4. An attested response goes through the usual extraction unchanged. Chains
   outside the indicator list, such as a newly listed Lithuanian chain or
   Lidl, are kept.

`LT_MARKET_INDICATORS` holds chain names observed in Pricelio's Lithuanian
catalogue that never appeared unsuffixed in the Latvian, Estonian, Polish,
Greek or Swedish samples (40 queries per market in December 2026). It is
not a definitive list of Lithuanian retailers and not an allowlist. Lidl is
excluded because Pricelio lists it in several markets. Matching is exact,
never by prefix.

Both rejections are `access` errors: never cached, shown as a Pricelio
source error, and other sources complete normally. Messages name at most
three currencies and five chains, without prices or response bodies.

An empty response cannot prove which market answered: a foreign catalogue
may simply not stock the product. The approved Pricelio controls in the
smoke checks and DEV acceptance therefore remain the real proof that the
Lithuanian catalogue is being served.

Troubleshooting:

- "non-Lithuanian catalogue" means Pricelio ignored `country=LT` or changed
  its parameter. Compare
  `/api/search?q=aperol&country=LT` with `country=SE` from a local browser,
  and inspect the requests the pricelio.app search page sends.
- "could not be verified as Lithuanian" with recognisable Lithuanian chains
  means Pricelio renamed a chain or the list needs a new indicator. Add it
  only after confirming the name is absent from other markets.
- Either error means the safeguard worked but Pricelio is not usable until
  the cause is fixed. Do not loosen the rules to make a control pass.

### Stock evidence by source

| Source | Available (`reported`) | Sold out (`reported`) | Anything else |
| --- | --- | --- | --- |
| Rimi | Enabled add-to-cart button | Similar-products button with "Šiuo metu prekės nėra", or a `-disabled` card | `unknown` (neither or both) |
| Drinkas | `.stock-status` `green` ("Yra N vnt.") or `orange` ("Liko tik N vnt.", low stock) | `.stock-status` `red` ("Išparduota") | `unknown` (no badge, no colour, another colour or conflicting colours) |
| Baltic XL, Vynomeka | `.in-stock-icon` | No marker known; every listing seen so far had the icon (Vynomeka search lists orderable products only) | `unknown` |
| Gėrimas.lt | `available: true` | `available: false` | `unknown` |
| Anereta, Bottlery, Prike, Wine Maker | `is_in_stock: true` | `is_in_stock: false` | `unknown` |
| SmartAkcija | Schema.org `InStock` | Other availability: not served (`not-in-stock`) | No availability: not served (`availability-unknown`) |
| Pricelio, Amber Drinks | Always `inferred` | — | — |

Every `unknown` listing is kept in the results with `inStock: false`, counted
in `extraction.missingAvailability` and reported as the source warning
"N listings had no stock status". Ranking never picks it as the best or
lowest-total offer, and it never produces a shelf-price estimate.

## Search API

`GET /api/scout/search?q=<query>[&refresh=1][&sources=<id>[,<id>…]]`

| Parameter | Meaning |
| --- | --- |
| `q` | Required. Trimmed and truncated to 100 characters; at least 2 characters. |
| `refresh=1` | Skips cached results. Fresh results are still cached. |
| `sources` | Optional comma-separated or repeated source IDs. Unknown IDs return 400. Omitted means all 12 sources. Results keep registry order in the `start` event. |

Access control runs before validation, caching or retailer requests:

| Case | Response |
| --- | --- |
| Signed out | The app middleware redirects to `/login` (307), like other Boozer API routes. The route itself also returns 401 if reached without a session. |
| Signed in without the verified owner profile | 403 `Forbidden` |
| Owner check failed | 500 `Unable to verify access` (logged server-side) |
| Invalid parameters | 400 with an `error` message |
| Valid owner request | 200 `application/x-ndjson; charset=utf-8` |

The owner is the user with a provisioned row in `profiles` (see
`neon/schema.sql`); Boozer reads it through the user's own session and
row-level security. All responses carry `Cache-Control: private, no-store,
no-cache, must-revalidate, max-age=0`. The route sets `runtime = 'nodejs'`,
`dynamic = 'force-dynamic'` and `maxDuration = 30`.

The body has one JSON event per line, written as each source completes:

1. `{ "type": "start", "query", "sources": [{ "id", "name" }] }`
2. One `{ "type": "source", …SourceResult }` per source, in completion order:
   `sourceId`, `sourceName`, `status` (`ok` or `error`), `offers`, optional
   `warning`, optional `error` with `errorKind`, `cached`, `fetchedAt` and
   `durationMs`.
3. `{ "type": "done" }`

Offers are unranked, as in Scout; the client ranks them with
`rankForQuery`. A slow or failing source never blocks the others. If the
client disconnects, the stream stops; in-flight retailer requests finish or
time out on their own.

## Result semantics

- **Genuine empty**: `status: "ok"`, no offers, no warning. Cached like any
  other result.
- **Degraded**: `status: "ok"` with a `warning`. Sources set `incomplete`
  when matching products may be missing (unreadable listings; Vynomeka
  result pages that failed, repeated, were capped or fell short of the
  declared total; SmartAkcija searches with more than 4 matching products,
  of which only 4 product pages are read; Amber Drinks searches redirected
  to another site); proxy fallback and missing stock status are informational
  and leave the result complete. An empty degraded result is not cached; a
  non-empty one is cached with its warning and `incomplete` flag, which are
  returned again on cache hits (an older entry with a warning and no flag
  counts as incomplete).
- **Failure**: `status: "error"` with `error` and `errorKind`. Never cached.
  Kinds are `access` (blocked: HTTP 401, 403, 407, 429, 451 or a bot
  challenge, or a Pricelio response withheld by the
  [market check](#pricelio-market)), `http`, `timeout`, `transport`, `format`,
  `structure`, `parser` and `unknown`.
- **Stock evidence** (`stockEvidence` on every offer) states how far
  `inStock` can be trusted. `reported`: the listing had an explicit
  availability signal. `inferred`: the source has none (Pricelio, Amber
  Drinks shelf prices, shelf-price estimates, SmartAkcija promotional
  estimates), so `inStock` is an assumption and never confirms stock at a
  branch. `unknown`: an expected signal was missing or unrecognised and
  `inStock` is false. See [Stock evidence by source](#stock-evidence-by-source).
- **Sizes**: retailer searches use `storeSearchTerm`, which strips sizes
  from the query. A size in the query never filters results; it is only a
  matching hint. Filter explicitly with `RankOptions.sizeFilter`.
- **Prices**: ranking computes price per litre from `volumeL × packCount`,
  optionally including courier delivery or free/cheapest pickup in the
  chosen city. Fulfilment rules and fee sources live in `stores.ts` and
  `fulfilment.ts`; unknown courier fees are assumed to be €4.99.

## Cache

`FileCache` stores one JSON file per key
`v{cacheVersion}:{sourceId}:{normalised store search term}`. Entries live for
12 hours by default. Locally the cache is under `.cache/scout`
(gitignored); on Vercel it is the instance temp directory, so it is
per-instance and best-effort. Cached results are shared by everyone allowed
through the owner gate, which is only the owner. Bump an adapter's
`cacheVersion` when its parsed semantics change.

## Configuration

All variables are optional. Never commit values.

| Variable | Default | Purpose |
| --- | --- | --- |
| `SCOUT_SOCKS_USER`, `SCOUT_SOCKS_PASS` | unset (direct) | Residential SOCKS5 service credentials (NordVPN service credentials, not the account login). Secrets. |
| `SCOUT_SOCKS_HOST` | `se.socks.nordhold.net:1080` | Proxy `host:port`. |
| `SCOUT_CACHE_DIR` | `.cache/scout`, or the OS temp dir on Vercel | File cache location. |
| `SCOUT_CACHE_TTL_HOURS` | `12` | Cache lifetime. |

Standalone Scout used the names `NORD_SOCKS_*`, `CACHE_DIR` and
`CACHE_TTL_HOURS`; Boozer uses the `SCOUT_` prefix. On Vercel, store
`SCOUT_SOCKS_USER` and `SCOUT_SOCKS_PASS` as Secrets scoped to Git branch
`dev` for DEV, never project-wide Preview (see
[the DEV deployment runbook](VERCEL_DEV_DEPLOYMENT.md)). Without them,
Pricelio, Bottlery and SmartAkcija are expected to fail with `access` errors
on Vercel, while Prike goes direct. Production has its own values, stored as
Sensitive variables scoped to Production only (configured for the
2026-12-26 promotion).

## Hosting notes

- **Region.** Scout runs in the project-wide Boozer function region,
  Frankfurt (`fra1`), set in `vercel.json` (Issue #50; see
  [function region](VERCEL_DEV_DEPLOYMENT.md#function-region)). There is no
  Scout-specific override, and per-route `preferredRegion` is deprecated in
  this Next.js version. Standalone Scout pinned `arn1` (Stockholm) in its own
  `vercel.json`. Until Issue #50, Boozer used Vercel's default `iad1`
  (Washington); the #46 DEV acceptance and both Washington benchmarks were
  measured there. Check SmartAkcija latency against its 20 s timeout and
  the 30 s function limit on DEV.
- **Dependencies.** `cheerio` and `socks-proxy-agent`. cheerio 1.2.0 (the
  latest release) still pins parser packages with published advisories
  (`domutils` 3, `htmlparser2` 10, `css-select` 5, `css-what` 6, older
  `parse5`). The `overrides.cheerio` block in `package.json` moves that subtree
  to the patched majors cheerio's `main` branch already uses (`domutils` 4,
  `domhandler` 6, `htmlparser2` 12, `dom-serializer` 3, `css-select` 7,
  `css-what` 8.1, `parse5` 8). `cheerio-select` 2.1.0 needs a small adaptation
  for those majors (`_compileToken` became `_compileUnsafe`, and `isTag` moved
  from `domutils` to `domhandler`). `patches/cheerio-select+2.1.0.patch`
  mirrors upstream's change and is applied by `postinstall`
  (`patch-package --error-on-fail --error-on-warn`), so a cheerio-select
  version bump fails installation instead of silently skipping the patch.
  `.vercelignore` allowlists `patches/` so Vercel builds apply it too.
  When cheerio releases against these majors, delete the patch, its
  `.vercelignore` entry, the `postinstall` script, `patch-package` and the
  parser overrides, then rerun
  `npm audit --omit=dev`, the offline tests and the full live smoke. Scout only
  uses static selectors from its own code, never user-supplied selectors.

## Scout screen

`/scout` (Issue #47) is the PWA's manual lookup screen. It reuses Boozer's
`PageHeader`, `BottomNav`, the shared headings, controls and notice states, and
the Wishlist form; it imports none of standalone Scout's shell, styles or
branding.

**Entry points.** The Scout tab restores its last URL without starting a search.
An idle field receives focus; a restored query does not. Tap the active tab to
return to the search field. Recalled results retain size and retailer filters.
Explicit searches come from "Find prices" on an expanded Wishlist row or
"Find current offers in Scout" on Item detail (name) and purchase edit (name
and bottle volume). `returnTo` adds a return action to the Scout header, labelled by
origin ("‹ Home", "‹ Wishlist", "‹ Purchases", "‹ Purchase", "‹ Stores",
"‹ Items"). It uses browser history when Scout was opened in the app, so the
previous page keeps its state, scroll position and expanded Wishlist row,
and otherwise navigates to `returnTo`. A direct visit shows no return action.

**When retailers are contacted.** Only after an explicit search: submitting
the field, tapping a recent search or Wishlist shortcut, refreshing, or
tapping a Scout link (which records a one-time search intent in
`sessionStorage`). Opening, reloading or bookmarking a `/scout?q=…` URL only
fills the field. Only the query text is sent; notes, budgets and paid prices
never leave Boozer.

**Search field.** One submit button: "Search" for new or edited text,
"Refresh" (bypassing the cache) when the field still holds the finished
search's query, and a disabled spinner while that search streams. Enter
behaves the same. An inline × ("Clear search") aborts any streaming search,
discards its late results, empties the field, removes the query from the URL
(keeping `returnTo`) and returns to the idle screen; preferences and excluded
words are kept. The browser's native search clear button is hidden.
Submit, Enter and one-tap shortcuts all use the shared query parser before
starting a search. Size-only, punctuation-only or non-Latin queries without
usable product tokens show inline guidance. The text stays editable, and
editing a Wishlist query preserves its origin. While the guidance is shown,
earlier results stay loaded but hidden, with a note naming their query; they
reappear once the query is edited.

**Before a search.** Recent searches (three shown, "Show all" for up to 8,
individually removable, clearable) and Wishlist entries as one-tap searches,
each with "Edit query" to adjust the query first.

**Results.** The client reads the NDJSON stream and shows offers as each
source arrives, with "N offers · x/12 sources". Each search has its own
`AbortController`; a new search aborts the previous one and ignores any late
events from it. Ranking uses the shared `rankOffers` and
`combinePurchaseOptionCards`, so only the same retailer's shelf and online
listings are combined; different retailers stay separate cards. While
sources are still arriving, the first scroll or touch freezes the list
order; newer offers wait behind a "Show N new offers" button. Results are
paginated 20 at a time. A failed source never removes other results. Empty
results distinguish genuine zero matches ("Edit query" focuses and selects
the input without searching), incomplete sources and outright failures
(retry and source details), and offers hidden by filters. The last search is
kept in memory for 10 minutes, so returning from the Wishlist form or
another page restores it without contacting retailers again.

**Offer cards.** A thumbnail (🍾 fallback), then the full retailer title with
"volume · ABV · retailer" and any regular price, discount and end date
beneath it, beside an independent right-hand price column: the price per
bottle or pack and the price per litre, with the active sort metric
emphasised. With "include delivery" on, both are the fee-inclusive values
ranking compares, captioned "incl. delivery", "incl. est. delivery" or
"incl. pickup", and the product price itself stays below them. Badges
show "Estimated shelf price", the channel and stock evidence (`reported` in
or out of stock, "Stock not confirmed" for inferred, "Stock unknown" for
unknown evidence and shelf estimates). Fulfilment and pickup notes for the
chosen city follow when they add information. The footer shows the source
(omitted when it only repeats the retailer) and observation age, for example
"Pricelio · 12 h ago". The card still names the actual retailer above.
Source failures and warnings remain available in Sources. The footer also shows
"+ Wishlist" and one short retailer link ("View product ↗", "Search
results ↗" or "Store website ↗") whose accessible name includes the
retailer.

**Filters and preferences.**
- A bottle size typed in the query (for example "Aperol 0.7 l") is
  preselected as a visible, removable size chip. The engine itself does not
  filter by size.
- Retailer chips with counts, €/L or €/bottle sorting, the delivery and
  pickup city, and "include delivery in €/L".
- Excluded words hide matching offers. As in standalone Scout they are
  scoped to the query's product words, persist between visits, show how
  many offers they hide, and can be revealed temporarily without deleting
  them. The banner counts each affected offer once (even if multiple words
  match) and changes to "Showing N excluded offers" when revealed; the
  words stay listed under Filters. When every offer is hidden, the empty
  state names the cause and carries the only reveal action.

Browser storage uses `boozer:scout:recent`, `boozer:scout:prefs` and
`boozer:scout:excluded-keywords` (plus two `sessionStorage` keys for
navigation). Standalone Scout's `boozer-scout:*` keys are left untouched.
Individual offer dismissal and pinned searches are not implemented.

**Comparison with previous purchases.** For each search,
`getScoutPurchaseReferences` reads once the owner's catalogue items whose
names overlap the query, then the newest purchase per item and bottle volume
(at most 25 items and 300 purchases). It does not load the purchase
history. An offer shows "9% cheaper than your last purchase (€17.49,
1 Mar 2026)" only if:
- exactly one catalogue item matches the offer title;
- the title has no other distinguishing words beyond the item name, its
  category and harmless retailer descriptors ("spiritinis gėrimas",
  "bottle");
- any product-type word in the title (gin/džinas, liqueur/likeris,
  whisky/viskis, vermouth/vermutas…) names a type the item's name or
  category already names, so "Hendrick's Gin" never matches "Hendrick's Gin
  Liqueur". English and Lithuanian synonyms are equivalent, and vermouth may
  be sold as "aperityvas". An item whose name and category name no known
  type gets no comparison against a typed title;
- every type the item's name names also appears in a title that names a
  type, so "Hendrick's Gin Liqueur" never matches "Hendrick's Gin" either.
  A title with no type word may omit a single named type ("Hendrick's" for
  "Hendrick's Gin"), but not part of a compound identity such as
  "Gin Liqueur";
- the offer and the item name do not state different ABVs (±0.5 points;
  the catalogue has no ABV field, so this applies only when the item name
  includes one); and
- the offer is a single bottle of the same volume (±1 ml) with a confirmed
  price.

Shelf prices are compared without delivery. Receipt aliases are not used:
they describe Boozer store receipts, not Scout retailers.

**Wishlist.** "+ Wishlist" opens Boozer's Wishlist form inline under the
offer. If the offer may already be on the Wishlist (same product words, or
the wish the search started from), you first choose to add it to an
existing wish or create a new one. New wishes use the query's product name.
The notes get three provenance lines in the Wishlist convention: the offer
(price, product, volume, ABV, retailer, product link), its conditions
(channel, regular price, offer end, stock uncertainty) and
"Checked YYYY-MM-DD via Scout". That date is when Scout fetched the offer's
source, in Europe/Vilnius time; a cached result keeps its original fetch
date, and the retailer's own update time is not used for it. When updating a
wish, the lines are appended below the existing notes, and the name and
other notes are kept unchanged.
Nothing is written until Save; Cancel leaves the results as they were.
Scout never creates catalogue items, purchases or stores.

## Source health checks

Live checks are manual and opt-in. They are not part of `npm test`, CI or
any schedule, and they never create issues.

```powershell
npm run scout:smoke                          # all 12 sources, 36 approved controls
npm run scout:smoke -- --source balticxl     # one source; no other source is queried
$env:SMOKE_QUERY = 'lillet blanc'; npm run scout:smoke   # ad-hoc search instead of the controls
```

The local checks read proxy variables from the shell, not from `.env.local`.
Without them they test direct access, which works outside datacenter
networks.

- **Controls.** `tests/scout/live/canaries.json` holds three owner-approved
  control products per source (query, expected product and volume,
  reference URL and confirmation date). The check reports incomplete
  coverage when a source has fewer than three approved controls, or a
  control is malformed, unapproved, for an unknown source or duplicates
  another control's reference.
- **What runs.** Each control query goes through the production adapter with
  fresh, uncached requests and the usual proxy settings, at most three
  sources in parallel and one query at a time per source. Reference pages
  are never fetched directly.
- **Identity.** A control matches by product URL, Rimi product code,
  Pricelio product UUID or SmartAkcija product page, never by name and size
  alone. The listing title must contain every normalised `nameTokens`
  entry and have the approved volume, a plausible price and a valid link.
- **Stock.** Matched listings keep `inStock` and `stockEvidence` in
  `results.json`, `summary.md` and `investigation.md`. Pricelio and Amber
  Drinks infer stock and are never warned about it. For the other sources a
  matched control is a `WARNING` with "listed as out of stock (reported by
  the retailer)" when the retailer marks it sold out, or "availability
  information missing: no recognised stock status on the listing" when its
  stock is `unknown`. The second usually means changed stock markup: the
  extraction line counts listings "without stock status" and the hypothesis
  points to the adapter's stock selectors.
- **Statuses.** `PASS`. `WARNING` (exit 0): missing, sold-out, stock-unknown
  or slow controls, partial extraction or a proxy fallback. `FAIL`: a search
  error, invalid matched data or no control found. `INCOMPLETE`: approved
  coverage is missing. `FAIL` and `INCOMPLETE` exit non-zero.
- **Reports.** Each run writes a gitignored folder
  `reports/scout-health/<timestamp>[-<source>]/` with `summary.md`,
  `results.json`, `investigation.md` (only when not `PASS`, including a
  hypothesis, the reproduction command and a Copilot-ready investigation
  prompt) and `excerpts/` (sanitised response excerpts of about 4 KB at most).
  IPs, e-mail addresses, credentials, tokens and the values of environment
  variables whose names contain USER, PASS, TOKEN, SECRET, KEY, AUTH or
  CREDENTIAL are redacted. Nothing is uploaded.

### Replacing a control

Controls are an owner-approved baseline. Never swap, remove or loosen one to
make a check pass.

1. Investigate first, using `investigation.md`. Distinguish a retailer
   assortment or URL change from a parser regression or an access problem.
2. If the product is really gone, the owner chooses a replacement and checks
   the exact product, volume and reference URL on the source.
3. Update the entry in `tests/scout/live/canaries.json` with the new
   `confirmedAt` date, keeping `approvedBy: "owner"`.
4. Run `npm test` (catalogue completeness) and
   `npm run scout:smoke -- --source <id>`.

## MCP tools

The authenticated Boozer MCP server (`app/api/mcp/route.ts`, MCP 0.3.2)
registers two read-only tools from `lib/mcp/scout-tools.ts`. The route verifies
the OAuth token and runs the owner/client/environment `check_access` gateway
call before the handler exists, so a denied request never reaches a retailer.
Neither tool calls the Boozer gateway or writes anything. Both are annotated
read-only, non-destructive and idempotent. Like the other Boozer tools they
return one JSON text content `{"environment":"dev"|"prod","result":...}`;
validation and policy errors return `isError` with `{environment, error}`.
The route allows 60 s (`maxDuration`) because a batch runs up to three Scout
searches in parallel and SmartAkcija alone may take 20 s.

**`search_offers`** input (strict):

| Field | Rule |
| --- | --- |
| `queries` | 1–3 different `{query, volume_ml?, offset?, snapshot?}`; query 2–100 characters |
| `volume_ml` | integer 10–5000; a hard size filter; must agree with a size typed in the query |
| `offset`, `snapshot` | continue a page: previous `next_offset` and `snapshot` |
| `limit` | offers per query, 1–25, default 10 |
| `sort` | `per_litre` (default, PWA €/l) or `bottle_price` (PWA €/bottle) |
| `include_fees` | rank by price plus the single-item delivery or pickup fee |
| `city` | a Scout city, default Vilnius |
| `refresh` | bypass the 12-hour cache |

Before any retailer request each query is checked with `queryProblem`
(`lib/scout/match.ts`): a query without a
Latin-script word or number besides a size (Cyrillic-only, punctuation-only
or only a size) can never match, because normalization keeps only Latin
letters and digits. Such an entry returns `{query, outcome: "invalid_query",
error}` and is not searched; the rest of the batch still runs. Lithuanian
diacritics (`Šampanas`), numeric names (`1800 tequila`) and mixed text
(`Jameson виски`, matched on `jameson`) are valid.
Queries in one call that share a retailer search term (sizes are stripped,
e.g. `Jameson` and `Jameson 1 l`) are fetched once. Each result is ranked with
`purchaseOptionCards`, the same pipeline as the screen, and reports `outcome`
(`offers`; `none_found` only when coverage is complete; otherwise
`inconclusive`), `total_matches`, `returned`, `next_offset`, `truncated`, a
16-hex `snapshot` of the ranked list (with `snapshot_changed` when a
continuation no longer matches; source results are ranked in registry order,
not completion order, so a fresh page and its cached continuation of the same
data keep the same snapshot and tied offers keep their positions, #68),
`other_sizes_ml` when a size filter hides
other sizes, and `coverage` (`complete`: no `failed` and no `partial`
sources; `sources`, `ok`, `cached`, `failed` `[{source, kind, error}]`,
`partial` `[{source, detail}]` for sources flagged `incomplete`,
informational `warnings`, `observed_from`, `observed_to`). Offers
are compact: rank, title, retailer and `retailer_id` (`retailer_policy:
"unknown"` for Pricelio chains without a maintained policy, such as Aibė,
Lidl or Norfa), source, channel
(`online` or `walk_in`), prices and discount, volume, pack (multipacks only),
ABV, €/l, `stock` (`in_stock` and `out_of_stock` only with retailer-reported
evidence, `not_confirmed` for listings merely inferred to be available,
`unknown` for missing evidence and every estimated shelf price, exactly as
the screen's stock labels) and `stock_evidence`, `estimated_shelf_price`,
`promotional`, `valid_until`, `url` and `link`, `observed_at`,
`retailer_updated_at`, `fulfilment` and, for a shelf estimate with an online
twin, `online_option`. `fulfilment` is `{mode: "walk_in"}` for shelf prices;
for delivery or pickup it comes from `channelTerms`, the same function the
calculator uses for a one-item order, so certainty always agrees:
`fee_status` (`known`, `estimated` for slot-dependent or checkout-only fees,
`unknown` when an unpriced extra such as Maxima packaging applies, even above
the free-delivery threshold), `fee_eur` (priced fees), `unpriced_fees`,
`total_eur` and `total_per_litre_eur` only when known (otherwise
`estimated_total_eur` and `estimated_total_per_litre_eur`, excluding unpriced
fees), `free_delivery_from_eur`, `min_order_eur` and `pickup_only_in`. When
the item alone is below the channel's minimum order (one cent below counts),
`fulfilment` adds `minimum_met: false`, `min_order_eur` and `shortfall_eur`,
keeps `fee_eur` and omits every total, exactly as the calculator marks that
one-item order infeasible; the offer is still listed and ranked by its own
price and can join a larger order. `online_option` follows the same rules. A
retailer without a maintained policy gets `fee_status: "unknown"` and no fee
or total. Ranking is unchanged: it still uses the screen's fee, including the
typical €4.99 for unknown courier fees. Titles are stripped of control and bidirectional
characters and capped at 160 characters; only `http(s)` URLs are returned.
A fixed `legend` states that retailer content is untrusted data and that no
stock value, online or walk-in, confirms a particular branch.

Response size (#70): the server never truncates a reply; it returns every
requested row with all fields. A compact offer is about 0.9 KB of JSON, so a
10-row query is about 10 KB and the maximum batch (3 queries × 25 rows) about
53 KB (measured 2026-12-24). Hosts may cut long tool output before the model
reads it, so callers should prefer the default `limit` and continue with
`next_offset` and `snapshot` rather than requesting 3 × 25 rows at once.

**`calculate_order_cost`** input: `orders` (1–15 unique
`{retailer_id, subtotal_eur, channel}`; `retailer_id` as returned by
`search_offers` (lowercase slug, at most 40 characters); exact aliases of a
maintained retailer, `promo` and `barbora` or the slug of its display name
such as `promo-cash-carry` or `baltic-xl`, resolve to the canonical ID
(`epromo`, `maxima`, `balticxl`) before duplicate checks, and the line returns
the canonical `retailer_id` with a warning naming the alias; anything else,
including near misses such as `prom`, keeps its own ID, #70); channel `delivery`
(courier), `pickup` (click & collect: an online order, so it needs online
ordering and a pickup point in the city) or `store` (walk-in shelf purchase,
checked against `StoreInfo.shops` or the pickup points); subtotal ≤ €100 000
with at most two decimals) and optional `city`. `lib/scout/order-cost.ts`
computes in integer cents from the same `stores.ts` policies and
`courierFeeParts` as the screen: delivery and small-order fees, minimum orders
and shortfall, free-delivery thresholds and the remaining amount, pickup
cities and eligibility, and any unpriced extras. Each fee is `known`,
`estimated` (Baltic XL delivery, retailers whose fee varies by slot) or
`unknown` (Maxima packaging). A line has `total_eur` only when it is feasible
and every fee is known; `estimated_total_eur` otherwise. Promo Cash&Carry is
walk-in only: `store` is feasible, `pickup` and `delivery` are not. A retailer
without a maintained policy (`policy: "unknown"`, e.g. Pricelio's `aibe`) is
costed at its walk-in price with an unverified-location warning; its
`delivery` or `pickup` line gets an unknown fee and `feasible: null`.
`minimum_met` means no known minimum order is violated, not that a minimum was
confirmed: it is also `true` when `minimum_order_eur` is `null` because the
channel has no minimum or (policy `unknown`) the minimum is unknown, where
`feasible: null` carries the uncertainty (#70). The
overall `status` is `payable`, `estimated`, `unverified` (some line cannot be
verified; no total) or `infeasible`; infeasible and unverified plans have no
payable total. Travel is never costed.

Tests: `tests/scout/order-cost.test.ts` (thresholds one cent below, at and
above, channels, unknown and estimated fees, retailer ID aliases, rounding, multi-retailer totals),
`tests/lib/boozer-mcp-scout.test.ts` (schemas, environment envelopes, no
gateway calls, volume and packs, sorting, paging and snapshots, batches and
cache, empty versus inconclusive, failures, untrusted content and PWA parity)
and `tests/lib/boozer-mcp-scout-route.test.ts` (denied requests make no
retailer request).

## Tests

`npm test` runs the offline Scout suite in `tests/scout/` with the rest of
Boozer: parsers against saved fixtures, matching, normalisation, ranking,
fulfilment, cache and failure semantics, health evaluation and reports,
SmartAkcija proxy routing, the Pricelio market request and check
(`pricelio-market.test.ts`, with sanitised real responses from six markets),
the service API and the route's owner gate and stream. Offline tests never contact retailers. Live smoke files
(`tests/scout/live/*.smoke.ts`) run only through
`vitest.scout-smoke.config.ts`.

## Migration record (2026-12-22)

On the pinned Scout commit, `npm test` (275 tests), lint, type checking,
build and `npm run smoke` passed: 12/12 sources and 36/36 controls. Boozer
ports the same adapters, fixtures and the 36 controls unchanged. The same
smoke from Boozer then passed 36/36. Both runs used the same local
workstation connection without proxy variables, so every request went
direct. All 36 matched controls had the same identity, title, store, price,
volume, stock, URL, warnings and extraction counts, and the source request
patterns were unchanged. Compare future runs by control ID (`1.1`–`12.3`)
and identity, not price.

Intentional additions over Scout: `stockEvidence`, `errorKind`, the
`sources` parameter, the owner gate and the `searchScout`/`rankForQuery`
service API. Search results are otherwise unchanged.

Of Scout's 275 tests, the 205 engine tests are ported to `tests/scout/`,
which adds 18 tests for the service, the route and the new fields (223 in
total). The other 70 cover Scout's screen and its browser-only state
(search history, dismissed offers, hidden keywords and preferences in
`localStorage`), which belong to the Scout screen. The Scout screen (#47)
reimplements that state in `lib/scout-ui/` with its own tests
(`tests/lib/scout-ui.test.ts`, `tests/components/ScoutApp.test.tsx`).

### Stock correction (PR #49 review)

Review of the port found that two Scout adapters could serve offers as
available without an availability signal. Drinkas treated any badge other
than red, including a missing one, as in stock. Rimi treated every card
without `-disabled` as in stock, so its real sold-out cards ("Šiuo metu
prekės nėra" with a similar-products button, 11 of 206 cards across 15 live
searches) were served as `reported` in stock. Both adapters now follow
[Stock evidence by source](#stock-evidence-by-source). Baltic XL also counts
missing availability, and SmartAkcija rejects offers without availability as
`availability-unknown` instead of `not-in-stock`. Health checks keep
`stockEvidence` and separate sold-out listings from missing stock markers.
These are intentional departures from Scout. The Drinkas, Rimi and Baltic XL
`cacheVersion`s were bumped. The offline suite now has 236 Scout tests. The
full smoke afterwards passed 36/36, with all 36 matched controls identical
to the migration run.

### Pricelio market fix (DEV acceptance follow-up)

DEV acceptance found Pricelio returning Swedish offers or nothing through the
Swedish proxy exit, while local direct runs from Lithuania passed. Standalone
Scout has the same latent bug. The adapter now requests `country=LT` and
withholds responses that are not demonstrably Lithuanian; see
[Pricelio market](#pricelio-market). Replaying the check over 240 captured
responses (40 queries in each of six markets) accepted all 39 non-empty
Lithuanian responses and none of the 158 non-empty foreign ones. The new
tests failed 11 of 17 against the previous adapter. The offline suite now
has 253 Scout tests. The local full smoke (direct from Lithuania, no proxy)
passed 36/36, with all matched controls identical to the previous run.
Whether `country=LT` overrides the Swedish proxy exit can only be shown on
DEV.

## Limitations

- The cache is per instance; cold instances search every source again.
- Retailer requests are not cancelled when the client disconnects.
- Retailer fees, pickup points and shelf policies in `stores.ts` are curated
  by hand and can go stale. Baltic XL's €50 minimum is modelled for delivery
  only; its published terms do not state a click & collect minimum.
- SmartAkcija reads at most 4 product pages. When more products match, the
  result is marked incomplete with a warning (so an empty one is inconclusive
  and not cached), but offers on the unread pages are still missing.
- Amber Drinks has merchant-configured search redirects. When one leads to
  another site (seen for `jameson`, which goes to an unrelated bennet.lt page),
  Amber's catalogue is not checked for that query: no offers, an incomplete
  warning, and no retry with other wording.
- Proxy access depends on one paid account.
- The Boozer live checks have only run locally with direct access. Behaviour
  from Vercel, including the proxy path and function-region latency, is
  verified during DEV acceptance.

## DEV acceptance checklist

Run on https://boozer-dev-fgolos.vercel.app/ after the reviewed commit
reaches `dev` and its deployment is verified (see
[the DEV deployment runbook](VERCEL_DEV_DEPLOYMENT.md)). Never use a
temporary Preview URL. Record each result with the deployed commit SHA.

Prerequisite: `SCOUT_SOCKS_USER` and `SCOUT_SOCKS_PASS` are configured as
Secrets scoped to Git branch `dev`, and the deployment was built after they
were added. Do not check their values.

Sign in as the owner, open the browser developer console on the DEV
hostname and define this helper. It prints one line per event with its
arrival time:

```js
async function scout(params) {
  const t0 = performance.now()
  const res = await fetch(`/api/scout/search?${params}`)
  console.log(res.status, res.headers.get('content-type'), res.headers.get('cache-control'))
  if (!res.ok) return console.log(await res.text())
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    for (let i; (i = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(i + 1)) {
      const e = JSON.parse(buffer.slice(0, i))
      console.log(Math.round(performance.now() - t0), e.type, e.sourceId ?? e.sources?.length ?? '', e.status ?? '',
        e.offers?.length ?? '', e.cached ?? '', e.errorKind ?? '', e.warning ?? e.error ?? '',
        (e.offers ?? []).slice(0, 3).map((o) => `${o.title} ${o.price} ${o.inStock ? 'in' : 'out'}/${o.stockEvidence}`).join(' | '))
    }
  }
}
```

1. **Authentication.**
   - In a private window, open `/api/scout/search?q=Aperol` signed out. The
     app login appears; no results are shown.
   - If a non-owner test account is available, the request returns 403.
     Otherwise, record this as covered only by automated tests.
   - In the owner session, `await scout('q=A')` and
     `await scout('q=Aperol&sources=vynoteka')` return 400.
2. **Streaming.** `await scout('q=Aperol&refresh=1')` returns 200,
   `application/x-ndjson` and `no-store`; `start` lists 12 sources. `source`
   events arrive progressively, not all at once, followed by `done`. Record
   the total time and SmartAkcija's arrival time (its timeout is 20 s).
3. **Cache.** Repeat `await scout('q=Aperol')` within a few minutes. Expect
   `cached` true for sources served by the same instance and a much faster
   response. Then `await scout('q=Aperol&refresh=1')` shows `cached` false
   for every source.
4. **All sources.** For each source, run its three control queries from
   `tests/scout/live/canaries.json` with `&sources=<id>&refresh=1` and confirm
   that the approved product appears at the approved volume with a plausible
   price. Record the price. Any error, warning or missing control is a
   finding to investigate against the latest local smoke report; "N listings
   had no stock status" means a retailer stock marker was not recognised.
5. **Proxy sources.** Pricelio, Bottlery, Prike and SmartAkcija return
   `ok` without a "Residential proxy failed" warning and without `access`
   errors. Pricelio offers name Lithuanian chains (Maxima, Rimi, Iki, …)
   with euro prices. A Pricelio market-check error means the safeguard
   worked, but Pricelio has not passed acceptance.
6. **Amber Drinks.** `await scout('q=Stoli&sources=amberdrinks&refresh=1')`
   returns `ok` with offers (no bot challenge or `access` error), all with
   `stockEvidence` `inferred` (walk-in shelf prices).
7. **Vynomeka.** Run its three controls. Prices with cents are correct
   (no merged or split digits). `await scout('q=Monin&sources=vynomeka&refresh=1')`
   returns `ok` with more than 32 offers (a second page was read) and no
   truncation warning. Offers name Vynomeka, never Vynoteka.
8. **SmartAkcija.** `await scout('q=Aperol&sources=smartakcija&refresh=1')`
   lists only Vynoteka offers (`reported`) and Promo Cash&Carry shelf
   estimates (`inferred`), each with a retailer link.
9. **Genuine empty.** `await scout('q=zzqxnotaproduct&refresh=1')` returns
   `ok` with zero offers and no warning or error from each source.
10. **Partial failures.** Note every source that returns `error` during
    steps 2–9, with its `errorKind`, and confirm that the other sources
    still complete. Do not change DEV configuration to provoke failures;
    forced failures are covered by automated tests.
11. **Isolation.** Wishlist, purchase capture and history still work, and no
    purchases, items, stores or Wishlist entries were created by searching.

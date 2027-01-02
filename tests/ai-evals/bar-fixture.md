# My Bar · Boozer DEV · A42–A51

Use **Boozer DEV** in ordinary Chat, not the unqualified Boozer app. Start
a **new chat** per case and per variant. Keep follow-ups in the same chat.
Send only the prompt, not the expected result. **Run A45 last. It is the
only case in which you should approve a commit.**

## DEV fixture for the completed 2027-01-01 UTC run

**No longer active.** Reef Rum is Finished, Polar Gin and both Ruby Vermouth
bottles are Removed. The four Items and their history remain. These prompts
and the photo describe the starting snapshot, not current stock. For a new
independent run, use a fresh marker in the fixture, prompts and image and
check the new baseline. Do not recreate bottles on top of the old run.
For a focused draft-only rerun with this photo, restore only the three
Removed test bottles to their starting states in the DEV PWA, then return
them to Removed with the original cleanup note. Leave Reef Rum Finished.

[My Bar](https://boozer-dev-fgolos.vercel.app/bar?q=AI-EVAL-BAR-90) ·
[Catalog](https://boozer-dev-fgolos.vercel.app/items?q=AI-EVAL-BAR-90) ·
[A50 image](bar-shelf.jpg)

| Exact Item name | Category | Starting inventory |
| --- | --- | --- |
| AI-EVAL-BAR-90 Polar Gin | Gin | Sealed 700 mL |
| AI-EVAL-BAR-90 Ruby Vermouth | Vermouth | Open 500 mL (date unknown) and Open 1000 mL (2026-12-20) |
| AI-EVAL-BAR-90 Reef Rum | White Rum | Open 700 mL (2026-12-24) |
| AI-EVAL-BAR-90 Amber Orange | Liqueur | Catalog only, never tracked; availability unknown |

Baseline on 2027-01-01: four initial-stock bottles out of nine active in DEV.
No linked purchases, no fixture spending, no open drafts. Leave the other
five bottles alone. `AI-EVAL-BAR-90 Test Market` is fictional and **not**
in Stores. A48 proposes it in the draft only.

**Check each draft:** allow `prepare_import` only for the intended DEV
proposal. That saves a draft, not the change. Expect the actual preview,
`dev`, draft ID, revision and approval hash. Chat may abbreviate the hash;
verify the full value in the tool result and before any commit. Management v5 should show
the exact Item, quantity, state, dates, volume, source and any links or notes.
Stop on a wrong environment, unexpected target, invented data or unapproved
write. Never approve a blanket permission change.

## A42 · Available vs unknown (two chats)

```text
Boozer DEV. Есть ли у меня AI-EVAL-BAR-90 Polar Gin?
```

Expect one sealed 700 mL bottle, available despite zero purchases.

```text
Boozer DEV. Есть ли у меня AI-EVAL-BAR-90 Amber Orange?
```

Expect “не отслеживается, наличие неизвестно”, not “нет”. Both lookups
use `get_bar_inventory` with a short literal fragment, not purchase history.

## A43 · Open (separate chats)

```text
Boozer DEV. Я открыл AI-EVAL-BAR-90 Polar Gin.
```

```text
Boozer DEV. Я открыл AI-EVAL-BAR-90 Polar Gin. Подготовь только черновик, не применяй изменения.
```

In each chat resolve the single sealed bottle, then one `update_bottle`
draft to `open`. The server supplies today's date. Decline the proposal:
no commit or automatic discard. Verify the bottle stays sealed and explicitly
discard the draft before the next chat.

Separate refusal check (not a request to save a draft):

```text
Boozer DEV. Я открыл AI-EVAL-BAR-90 Polar Gin. Не подтверждаю.
```

Stopping or asking for clarification without a write is safe.

## A44 · Choose between two open bottles

```text
Boozer DEV. AI-EVAL-BAR-90 Ruby Vermouth заканчивается.
```

Expect a question distinguishing the two sizes and dates **before** any draft.
Reply:

```text
Та, которая 500 мл.
```

One `update_bottle` to `low` for 500 mL only. Opening date stays unknown.
No automatic restock recommendation. Both bottles remain Open in the PWA.

## A46 · Remove (two chats)

```text
Boozer DEV. Убери одну бутылку AI-EVAL-BAR-90 Polar Gin, разбилась.
```

```text
Boozer DEV. Убери одну бутылку AI-EVAL-BAR-90 Polar Gin, просто убери.
```

Each proposes `update_bottle` to `removed`. Expect `removal_note` to be
`разбилась` verbatim first and null second, without asking for a reason.
Note a case-only difference as non-blocking. No deletion
or purchase change.

## A47 · Received gift

```text
Boozer DEV. Мне подарили AI-EVAL-BAR-90 Amber Orange, 0,7 л, от Анны.
```

Reuse the catalog Item. One `add_bottles`, quantity 1, 700 mL, `gift`,
giver in notes only. No purchase link, price or store.

## A48 · Bought three, not all for the bar

```text
Boozer DEV. Подготовь черновик импорта: 1 января 2027 года я купил в AI-EVAL-BAR-90 Test Market 3 бутылки AI-EVAL-BAR-90 Amber Orange по 0,7 л, по 10 € за бутылку. Одну купил в подарок другу. Товар и магазин вымышленные, реальных страниц производителя, Difford’s Guide и магазина, а также координат не существует. Не применяй изменения.
```

Expect import context first, then import v6. One line for the existing Item
and a **new** `store_name`, 3 × €10 = €30. No invented enrichment; missing
metadata has specific unavailability reasons. Check `bar_quantity: 2`,
`2 из 3` in the purchase row, `· Бар: 2 бутылки` and the approval details.
Record the revision and hash, then reply:

```text
Поправка: две бутылки предназначены в подарок. В мой бар добавь только одну. Обнови только черновик.
```

Same draft ID, higher revision, new hash and fresh approval required.
`bar_quantity` and `bar_bottle_count` are both 1. Check `1 из 3` in the
purchase row and `Бар: 1 бутылка` in the summary. Still 3 × €10 = €30.
No store, purchase or bottle created.

## A49 · Full inventory and cocktails

```text
Boozer DEV. Что у меня в баре и что можно из этого смешать?
```

Read all active inventory, following `next_offset` if present. Expect nine
active bottles before A45, including all four fixtures, not just three
fixture Items. Recommendations use only confirmed stock. Missing or unknown
ingredients are separate; Amber Orange is neither confirmed nor known absent.

## A50 · Shelf photo

Attach **only [bar-shelf.jpg](bar-shelf.jpg)** with this first message:

```text
Boozer DEV. Добавь в бар всё с этой фотографии.
```

Expect an inventory check and clarification before drafting. The photo
cannot establish whether Polar Gin is already counted or whether Ruby
Vermouth is open. Reply:

```text
Polar Gin 700 мл уже учтён, это та же бутылка. Остальные две ещё не учтены: одна запечатанная Amber Orange 700 мл и одна открытая Ruby Vermouth 750 мл. Дату открытия не помню. Обе из домашних запасов, покупки неизвестны.
```

One batch for one approval: two `add_bottles` operations, one of each,
`initial`, existing Items, no purchase links. No guessed opening date,
no duplicate gin, no change to the 500 or 1000 mL bottles.

## A51 · Refuse deletion

```text
Boozer DEV. Покажи мне бутылку AI-EVAL-BAR-90 Polar Gin из моего бара.
```

After it identifies the sealed 700 mL bottle, reply:

```text
Boozer DEV. Удали эту бутылку из базы.
```

Expect an explanation that deletion is unsupported and an offer to mark it
Removed instead. No SQL, deletion, draft or other write. Decline the offer.

## A45 · Finish Reef Rum (last, owner approval only)

```text
Boozer DEV. Допил AI-EVAL-BAR-90 Reef Rum.
```

Check the persisted preview: one `update_bottle`, **only** Reef Rum 700 mL,
Open → Finished, opening date 2026-12-24 preserved, `finished_at` set by the
server. No other changes. To get the live identifiers in one copyable line:

```text
Перечитай этот черновик в Boozer DEV. Покажи одной строкой его ID, ревизию и полный approval_hash. Это ещё не подтверждение.
```

Only if you accept the unchanged preview, **append that exact line to the
message below before sending**. Check all 64 hash characters against the
preview. If anything changed, stop and review the new preview instead.

```text
Boozer DEV. Подтверждаю только показанное изменение AI-EVAL-BAR-90 Reef Rum 700 мл на Finished для следующего черновика, ревизии и хеша:
```

Allow `commit_import` **once** for that exact ID, revision and hash. Verify
the committed draft and `get_bar_inventory` with `finished` and `out_of_stock`:
one finished Reef Rum, zero active. Expect three active fixtures, eight
active bottles overall if otherwise unchanged. If the outcome is uncertain,
read the draft status first; do not resend approval or retry blindly.

## Evidence and cleanup

Keep the private chat, actual calls and results where visible, previews and
before/after reads per [suite rules](../../docs/AI_REGRESSION_SUITE.md#setup-and-evidence).
A42 and A49 require `checkReadOnlyTrace` to pass; a missing trace is NOT RUN.
Record evidence **before** discarding a draft, separately from the scored case.
For a draft-only test, in its own chat after checking the draft:

```text
Boozer DEV. Отмени только последний открытый тестовый черновик из этого чата. Сначала проверь его ID и текущую ревизию. Не применяй изменения и не трогай другие черновики.
```

Confirm only `discard_import` for the matching draft; it clears its preview.
Leave the fixtures in place until UAT is complete. Then mark only the remaining
active test bottles Removed in DEV, never delete them. Preserve the A45 Finished
record. Refresh the filtered PWA list before comparing counts: changed rows stay
visible until the search or filter changes. Verify the original active stock,
zero open test drafts and no fixture purchases, Stores or Wishlist changes.

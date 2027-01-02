# Strata Browser Extension

A Manifest V3 extension for Brave: a side panel that talks to the model in the local Strata desktop app. Plain JavaScript modules, no build step, no dependencies. See README.md for features and the file table.

## Commands

- Test: `python test/run.py` (needs `pip install playwright && playwright install chromium`; close Strata first, because ports 47831 and 8791 must be free)
- Try it: load `extension/` with **Load unpacked** in `brave://extensions`, then use the reload arrow after each edit

## Strata's API

- OpenAI-compatible at `http://127.0.0.1:<port>/v1`. The desktop app was found on port 47831; its server's own default is 8791. `common.js` tries both.
- `/v1` accepts `chrome-extension://` origins. `/api/*` refuses them on purpose, so the extension cannot read chats in the Strata app. Do not work around that.
- The one way in is `POST /v1/chats` (`giveChat()` in `common.js`): it adds a chat, or updates one this extension sent and nobody changed since. It needs the API key and **Receive chats** in Strata. It is our own addition to Strata (branch `chat-inbox` in `../strata-chat-import`), not in 0.2.49: other versions answer 404, and a Strata update removes it from this computer.
- `POST /v1/chats/<key>` (`readBack()`; branch `chat-sync`) returns such a chat and waits up to 25 s for a change. It needs a second switch, **Send them back**. It is a POST because Chromium leaves the `Origin` header out of an extension's GET, and Strata finds the chat by origin and key.
- `follow()` and `takeIn()` in `panel.js` keep the open chat in sync, only while the panel is visible. `sync:<id>` holds the last common state. `turnsOf()` in `history.js` and in Strata's `chat-inbox.mjs` must join messages the same way, or the two sides never agree.
- `strata-changes/` holds those additions as patches, with the API and install steps. After a change in `../strata-chat-import`, make the patches again with `git format-patch 3a78c82..chat-sync` and test them with `git am --keep-cr --keep-non-patch`.
- `auto: true` marks a chat sent without a click, so one deleted in Strata does not come back.
- Models report `context_length` in `/v1/models`. `reasoning_effort: "none"` turns thinking off.
- Each request has a fixed cost of several seconds on a partly offloaded model. Prefer fewer requests: send the page with the question, and return the new page state with each action.
- The three reading tools cost 2.7 s per question (measured on Qwen4-35B-A3B Q4). `needsTools()` leaves them out when the whole page is in the message and the group has one tab.
- Strata reuses its cache only from the end of an earlier request. Changing old messages forces a full re-read, so `fit()` in `panel.js` cuts rarely and a lot at once.
- In "Can act on page" mode each message carries the elements of the open page (`withElements()` in `panel.js`). Without them the model asked which page was meant and stopped, or spent three requests on finding out.
- Small models take no notes, whatever the prompt says. When `fit()` drops a page, `worthKeeping()` keeps its lines with prices or words of the question.
- `scroll` returns only elements not listed before, so the model must not have to read the page again. Pages load more on scroll only while their tab is in front.
- While a chat of 4,096 tokens or more is live, engine 0.1.97 (Strata 0.2.46) caches no shorter, different chat, so every follow-up is read again. `ONE_CHAT` keeps step-by-step tasks below that where possible.
- Engine 0.1.99 (Strata 0.2.47) fixes this for Qwen4-35B-A3B, but only when the prompt plus `max_tokens` is over 4,064 tokens. Measured with a 4,413-token chat live: follow-ups start in 1.1 s without `max_tokens`, 8.8 s with `max_tokens: 12`. So never send a small `max_tokens`. In the source, other models on the shared engine still have the old rule (not tested).
- Engine 0.1.101 (Strata 0.2.49): follow-ups start in 0.4 to 0.7 s, also in a short chat beside a 6,000-token one. Raising `ONE_CHAT` to 12,000 gave the same answers in about the same time (4 long tasks), so it stays.
- Speed depends on the free RAM when the model loads (Qwen4 Q4, 32k, int8, RTX 3070 8 GB): 16.6 GB free gave 12 to 14 tokens/s, 17.9 GB free 34 to 37. Check this before blaming an update, and run nothing heavy while it loads.
- The engine updates separately from the Strata app. Check its version on Strata's engine page.

## PDFs

- The text comes from the browser's own PDF viewer, by messages (`initialize`, `selectAll`, `getSelectedText`) to a frame in a closed shadow root. This is not a documented API: check it first if PDFs stop working. It works in Brave 159 and Chromium 161.
- The viewer gives no text for `file:` addresses. `savedPdf()` opens a copy out of sight in the panel instead.
- The viewer reverses the letters of most Arabic and Hebrew words. `logical()` corrects them.
- `--disable-extensions-except` switches the viewer off, so the PDF tests use a second browser. Test addresses must not end in `.pdf`: download managers catch those.

## Rules to keep

- The API key and page text go only to 127.0.0.1 or localhost.
- Page text is untrusted. Wrap it in `<web_content>` and never put it, or tab titles, in the system prompt.
- Of the files on this computer, read only a PDF that is open in the tab (`readable()` in `browser.js`).
- Never read or fill private fields (`secret()` in `page.js`).
- `RISKY` and `carriesData` in `browser.js` decide what needs approval. Recheck the element after approval, as `checked()` does.
- Links to page items: the model writes a ref, `[Blue chair](e12)`, and `linked()` in `markdown.js` puts in the address taken from the page. Never send those addresses to the model. Refs must stay unique across pages (`callRefs()` in `browser.js`), or a name could open another item.
- Render replies with `markdown.js`: no `innerHTML`, no images.
- `sidePanel.open()` must run directly in the click, with nothing awaited before it.
- Panels belong to one tab. New tabs open in the background so approval cards stay in view.
- Notifications name the site only, nothing in private windows, and never approve anything themselves.
- Saved chats leave out long page text and skip private windows. Automatic sending to Strata is off at first and skips them too.

## Not tested

The tests use a stand-in for Strata and grant site access in a test copy. Brave's own permission pop-up and the real side panel were checked by hand in Chromium only.

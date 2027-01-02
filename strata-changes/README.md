# Changes to Strata for two-way chats

The extension works with the official Strata app. Sharing chats with Strata's own chat list needs three additions, which are not in the official release (0.2.49). They are kept here.

This is not an official part of Strata. It is based on [Strata 0.2.49](https://github.com/Niko1221/Strata/tree/v0.2.49) by Niko1221 and the Strata contributors, under the [MIT License](LICENSE).

## What they add

| Patch | Adds |
|---|---|
| `0001` | **Import conversation**: opens a chat saved with "Export as Markdown" as a new chat |
| `0002` | **Receive chats**, under **Serving**: apps on this computer can add chats |
| `0003` | **Send them back**, under **Serving**: an app can read back the chats it added |

Import has been proposed to Strata in [issue 13261](https://github.com/Niko1221/Strata/issues/13261), and Receive chats in [issue 13262](https://github.com/Niko1221/Strata/issues/13262). Send them back has not been proposed.

## Safety

- Both switches are off until you turn them on, and both need an API key.
- Only browser extensions and pages on this computer can use them, not other devices.
- An app can read back only the chats it added. It cannot list, open or delete others.
- If a chat changed on both sides, both versions are kept.

## Install (Windows, Strata 0.2.49 only)

1. Download `strata-0.2.49-chat-sync.zip` from [Releases](https://github.com/indirson/strata-browser-extension/releases) and unzip it.
2. Quit Strata.
3. In the unzipped folder, open PowerShell and run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```

4. Open Strata, go to **Serving** and turn on **Receive chats** and **Send them back**.

The script stops without changing anything if Strata has another version or its files were changed by something else. It does not touch your chats or models.

To remove the changes, quit Strata and run `undo.ps1` the same way. The pack contains the original files. A Strata update also removes the changes; do not reinstall them on a newer version.

## Build it yourself

You need Git and Node.js 24.12 or later.

```
git clone --branch v0.2.49 https://github.com/Niko1221/Strata
cd Strata
git am --keep-cr --keep-non-patch path/to/strata-changes/*.patch
cd app/host
npm ci
npm run build
node --test tests/chat-inbox.test.mjs tests/session-export.test.mjs
```

The results are `app/host/dist` and the four changed files in `app/host/server`: `index.mjs`, `serving.mjs`, `util.mjs` and `chat-inbox.mjs`.

## The API

Both calls need the header `Authorization: Bearer <API key>`. A chat belongs to the browser extension that sent it, so Strata also uses the `Origin` header.

### `POST /v1/chats`

Adds a chat, or updates one sent before.

```json
{
  "key": "my-chat-1",
  "title": "Chairs",
  "messages": [{ "role": "user", "content": "Hi" }, { "role": "assistant", "content": "Hello" }],
  "auto": true,
  "base": "version from an earlier answer"
}
```

- `key`: the app's own name for the chat.
- `auto` (optional): the person did not click. A chat deleted in Strata then stays deleted.
- `base` (optional): the version the app has seen. It lets the app replace that version.

The answer has an `id`, a `version` and a `status`: `created`, `updated`, `unchanged` or `skipped`. An empty `version` means Strata has newer messages to read first.

### `POST /v1/chats/<key>`

Returns the chat, or waits for a change.

```json
{ "seen": "state from the last answer", "wait": 25 }
```

- `wait`: up to 25 seconds. Strata answers as soon as the chat differs from `seen`.
- The answer has `state`, `version`, `writing` (Strata is writing an answer) and `messages`, or `unchanged: true` when the time is up.
- Only text is returned: no files, pictures, steps or reasoning.

| Error | Meaning |
|---|---|
| 401 | Wrong or missing API key |
| 403 | The switch is off, no key is set, or the app is not allowed |
| 404 | This app has no such chat, or it was deleted |

## Not tested

- macOS and Linux.
- The translations were not checked by native speakers.
- Strata's tests that open a browser. Some of its other tests fail on the test PC with and without these changes.

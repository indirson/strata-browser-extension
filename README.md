# Strata Browser Extension

A side panel for Brave that connects to the model running in your local Strata app. It can chat, read the page you have open, and act on it with your approval.

<img src="docs/panel.png" width="320" alt="The Strata side panel with a message box and three suggested questions">

This is a separate project. It talks to Strata through its local API and contains none of Strata's code.

## What it does

- **Chat** with the model loaded in Strata, with a stop button and a token count.
- **Read pages.** Ask about the open page, or summarize it in one click.
- **Open what it found.** Products, headlines and other items in an answer link to their own page.
- **Read PDFs** open in the browser, the same way as pages. In a long one, Strata searches for the parts it needs.
- **Right-click selected text** to ask about, explain, summarize, translate or improve it.
- **Act on pages.** It clicks, types, picks from lists, scrolls, and opens addresses and tabs.
- **Stay in its own tab group.** The panel shows only on the tab where you opened it.
- **Add your own shortcuts** in **Settings**. Each saved prompt becomes a button above the message box.
- **Save chats** so you can search what was said in them, reopen and continue them.
- **Send chats to the Strata app**, with a button or after every answer. See [below](#chats-in-the-strata-app).
- **Copy an answer or try again** with the buttons below it. Press **Esc** to stop an answer.
- **Notify you** when it needs approval or is done while you are on another tab. You can turn this off in **Settings**. If nothing appears, check that your computer allows notifications from your browser. In Windows, that is **Settings → System → Notifications**.

## Requirements

- Brave, or another Chromium browser, version 116 or later
- The Strata desktop app with a model loaded

## Install

1. Download this repository (**Code → Download ZIP**) and unzip it.
2. Open `brave://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Press **Alt+Shift+S** on any web page, or click the extension's icon. You can change the keys in the extension's settings.

### Connect to Strata

Most people can skip this: the extension finds Strata by itself on its usual port, 47831 (it also tries 8791). If it can't connect:

1. In the Strata app, open **Serving**.
2. Copy **API base URL on this computer**. It looks like `http://127.0.0.1:47831/v1`, and the number after `127.0.0.1:` is the port.
3. In the extension's side panel, open **Settings** (the sliders icon at the top right) and paste it into **Strata address**.
4. If you set an API key in Strata, enter it in **API key**.
5. Click **Test connection**, then **Save**.

**To check only the port:** in Strata, open **Settings → General → Advanced** and look under **App port**. It says, for example, "Using port 47831 now." Put that number in the address: `http://127.0.0.1:47831/v1`.

Don't use **Model server port** (usually 18500), which is just below it. That one is for Strata's internal use.

### Chats in the Strata app

**Send to Strata**, in the list of saved chats, adds the open chat to Strata's own chat list. Sending it again updates it there. If you went on with it in Strata, your copy stays and the new one is added beside it.

This needs a version of Strata with **Receive chats**, which is not in the official release yet (0.2.49). With other versions, the button offers a file instead.

1. In Strata, open **Serving**. Set an API key if there is none, and turn on **Receive chats**.
2. Put the same key in the extension's **Settings**, in **API key**.
3. To send every chat by itself, also tick **Send every chat to Strata automatically**. Chats in private windows are left out.

The extension can only add chats. It cannot read, change or delete others in Strata.

## Page access

Choose one below the message box:

| Mode | What Strata can do |
|---|---|
| Chat only | See only your messages |
| Can read page | Read the open page and other tabs in its group |
| Can act on page | Also click, type and open pages |

### PDFs

Open a PDF in the browser, open the panel and ask. The PDF turns blue while Strata reads it, because the browser gives out only selected text. Click the PDF to clear that.

For PDFs saved on your computer, first open `brave://extensions`, click **Details** on this extension and turn on **Allow access to file URLs**. Strata reads only the PDF you have open, and no other kind of file.

If a download manager saves PDFs instead of letting the browser open them, open the saved file in the browser, or take PDF off the download manager's list of file types.

## Privacy and safety

- Messages and pages go only to Strata on your computer. Other addresses are refused.
- Brave asks before the extension can use a site. You can allow one site or all of them.
- By default, it asks before important steps such as sending, buying, deleting or submitting a form. You can make it ask before every action.
- It does not read or fill password, card, one-time code or file fields.
- It does not open addresses on your computer or home network.
- Notifications name the website only, never page text. In private windows they don't name it either.
- Saved chats stay in your browser profile, without long page text. Chats in private windows are not saved.

**Know the limits.** Important steps and private fields are recognized mostly by their wording, so some can be missed. A web page can also contain text that tries to mislead the model. Watch it closely on sites where a click can spend money or publish something.

## Known limits

- It cannot see images or read embedded frames. That includes scanned PDFs, and PDFs shown inside another page.
- A long PDF does not fit in the model's memory at once, so a summary covers only the first part.
- Some sites ignore automated clicks.
- Small models may struggle with tasks that take several steps. A task ends after 25 steps with what was found so far. Send “continue” to go on.

## Development

There is no build step. Edit the files in `extension`, then click the reload arrow in `brave://extensions`.

| File | Purpose |
|---|---|
| `background.js` | Opens the panel and handles the right-click menu |
| `panel.js` | Chat, streaming and the task loop |
| `browser.js` | The model's tools and the approval rules |
| `page.js` | Reads and acts inside a web page, and reads PDFs |
| `session.js`, `history.js` | Tab groups and saved chats |

Run the tests with Strata closed:

```
pip install playwright
playwright install chromium
python test/run.py
```

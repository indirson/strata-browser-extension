# Strata Browser Extension

A side panel for Brave that connects to the model running in your local Strata app. It can chat, read the page you have open, and act on it with your approval.

<img src="docs/panel.png" width="320" alt="The Strata side panel with a message box and three suggested questions">

This is a separate project. It talks to Strata through its local API and contains none of Strata's code.

## What it does

- **Chat** with the model loaded in Strata, with a stop button and a token count.
- **Read pages.** Ask about the open page, or summarize it in one click.
- **Right-click selected text** to ask about, explain, summarize, translate or improve it.
- **Act on pages.** It clicks, types, picks from lists, scrolls, and opens addresses and tabs.
- **Stay in its own tab group.** The panel shows only on the tab where you opened it.
- **Save chats** so you can search, reopen and continue them.

## Requirements

- Brave, or another Chromium browser, version 116 or later
- The Strata desktop app with a model loaded

## Install

1. Download this repository (**Code → Download ZIP**) and unzip it.
2. Open `brave://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Press **Alt+Shift+S** on any web page.

The extension looks for Strata on ports 47831 and 8791. For another port, change the address in **Settings**. If you set an API key in Strata, enter it there too.

## Page access

Choose one below the message box:

| Mode | What Strata can do |
|---|---|
| Chat only | See only your messages |
| Can read page | Read the open page and other tabs in its group |
| Can act on page | Also click, type and open pages |

## Privacy and safety

- Messages and pages go only to Strata on your computer. Other addresses are refused.
- Brave asks before the extension can use a site. You can allow one site or all of them.
- By default, it asks before important steps such as sending, buying, deleting or submitting a form. You can make it ask before every action.
- It does not read or fill password, card, one-time code or file fields.
- It does not open addresses on your computer or home network.
- Saved chats stay in your browser profile, without long page text. Chats in private windows are not saved.

**Know the limits.** Important steps and private fields are recognized mostly by their wording, so some can be missed. A web page can also contain text that tries to mislead the model. Watch it closely on sites where a click can spend money or publish something.

## Known limits

- It cannot see images or read embedded frames.
- Some sites ignore automated clicks.
- Small models may struggle with tasks that take several steps.

## Development

There is no build step. Edit the files in `extension`, then click the reload arrow in `brave://extensions`.

| File | Purpose |
|---|---|
| `background.js` | Opens the panel and handles the right-click menu |
| `panel.js` | Chat, streaming and the task loop |
| `browser.js` | The model's tools and the approval rules |
| `page.js` | Reads and acts inside a web page |
| `session.js`, `history.js` | Tab groups and saved chats |

Run the tests with Strata closed:

```
pip install playwright
playwright install chromium
python test/run.py
```

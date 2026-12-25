# BuildGuide

Paste a link to flat-pack furniture or a tent, and get a 3D assembly guide that reads each step aloud and answers questions.

<p>
  <img src="docs/desktop.png" width="72%" alt="Step 6 of the bookcase sample: the exploded 3D model with the back panel highlighted, the step card below it, and the assistant's answer on the right">
  <img src="docs/phone.png" width="21%" alt="Step 6 of the tent sample on a phone">
</p>

**[Open the demo](https://max-lsne.github.io/buildguide/)**: two built-in samples, no key needed. It does not call Claude.

Most of the code was written by Claude Code, directed by Maxence Laisne.

## Run it

You need Node 22.19 or newer. New guides also need a Claude API key, and each one is a paid call.

```bash
git clone https://github.com/max-lsne/buildguide.git
cd buildguide
npm ci
cp .env.example .env   # add your ANTHROPIC_API_KEY
npm run dev            # then open http://localhost:5173
```

Without a key, the samples still work. `MOCK_CLAUDE=1 npm run dev` runs the full flow with a canned plan. `.env.example` lists every setting.

## How it works

1. The server downloads the page behind the link and the assembly PDFs it points to.
2. Claude reads the PDFs, page text and photos, and returns one JSON plan: parts, positions, steps.
3. The server repairs broken references in the plan and saves it.
4. The browser draws the plan with Three.js and reads the steps with its own speech engine.
5. In chat, Claude answers from the plan and the manual, and can move the 3D view.

## Design decisions

| Decision | Reason | File |
|---|---|---|
| One schema defines the plan for Claude, server and viewer | The viewer never has to guess a format | `shared/plan.ts` |
| Parts that no step uses are shown and marked | Hiding them would hide a mistake in the plan | `shared/plan.ts` |
| The API answers only your own machine by default | It has no login and can spend your API credits | `server/src/guard.ts` |
| Links to private network addresses are refused | A pasted link must not reach your local network | `server/src/fetcher.ts` |
| In chat, the current step goes after the question | The long, cached part of the prompt stays the same | `server/src/chat.ts` |
| The assistant without a key is plain rules | The demo can run it in the browser | `shared/assistant.ts` |

## Known limits

- Plans can be wrong, and this repo has no accuracy benchmark. Follow the manufacturer's safety instructions.
- 3D parts are simple shapes, and sizes can be estimates.
- Some shops block automated downloads. Paste the PDF link instead.
- Voice commands are English only and need a browser with speech recognition, such as Chrome, which normally sends the audio to Google.
- `BUILDGUIDE_ALLOWED_HOSTS` opens the API to other machines without a login. Use it only on a network you trust.

## Tests

```bash
npm run typecheck
npm test
```

The tests cover the plan repair, access rules, link and PDF checks, voice commands, and the demo. They never call Claude. CI also builds the app and the demo.

## Licence

[MIT](LICENSE)

# Gist: AI web page summariser

Paste the link to any web page and Gist gives you a short summary and the key points. The backend downloads the page, pulls out the main text and sends it to a free AI model (Google Gemini) to summarise.

**Live demo:** https://gist-ai-summarizer.netlify.app

![Gist home page](docs/home.jpg)

| Loading state | Summary of a real page |
| --- | --- |
| ![Loading state](docs/loading.jpg) | ![Summary card](docs/result.jpg) |

## Tech stack

| Part | What I used |
| --- | --- |
| Frontend | React 18 with Vite |
| Backend | Node.js and Express |
| Scraping | Node's built-in `fetch` plus [cheerio](https://cheerio.js.org/) to parse the HTML |
| AI | Google Gemini API (free tier). Groq also works as a backup |
| Hosting | Netlify (static site for the frontend, Netlify Functions for the API) |

The visual style follows my portfolio site (DM Serif Display and Geist fonts, glass cards and the music section labels).

## Project structure

```
ai-web-summarizer/
├── backend/
│   ├── src/
│   │   ├── server.js       Express server (POST /api/summarize)
│   │   ├── handler.js      validates input, runs scrape + summarise, builds the reply
│   │   ├── scrape.js       downloads the page and extracts the readable text
│   │   └── summarize.js    calls Gemini (or Groq) and parses the JSON answer
│   ├── test/               tests (node:test)
│   └── .env.example        copy this to backend/.env
├── frontend/
│   ├── src/
│   │   ├── App.jsx         page layout, form, states
│   │   ├── api.js          the fetch call to the backend
│   │   └── components/     Loader, SummaryCard, Petals
│   └── vite.config.js      sends /api requests to the backend in dev
├── netlify/functions/      the same backend logic wrapped for Netlify
└── netlify.toml            build settings for the deploy
```

## Running it locally

You need **Node.js 18 or newer** (I used Node 22).

### 1. Get a free API key

Go to [Google AI Studio](https://aistudio.google.com/app/apikey), sign in with a Google account and click "Create API key". It is free and does not need a card.

(If you would rather use Groq, get a key from [console.groq.com/keys](https://console.groq.com/keys) instead.)

### 2. Start the backend

```bash
cd backend
npm install
cp .env.example .env
```

Now open **`backend/.env`** and paste your key:

```
GEMINI_API_KEY=your_key_here
```

The `.env` file goes **inside the `backend` folder**, next to `package.json`. It is listed in `.gitignore`, so the key never gets committed.

Then start the server:

```bash
npm run dev
```

The API runs on http://localhost:5000. You can check it at http://localhost:5000/api/health, which should show `"aiConfigured": true`.

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173, paste a link and press **Summarize**.

In development Vite forwards every `/api` request to `localhost:5000` (see `vite.config.js`), so the frontend does not need any `.env` file of its own.

### Running the tests

```bash
cd backend
npm test
```

The tests check the text extraction, the URL checks, the JSON parsing and one full request (a local test page goes through the scraper, with the Gemini call stubbed out so no key is needed).

## API

**`POST /api/summarize`**

Request body:

```json
{ "url": "https://en.wikipedia.org/wiki/Web_scraping" }
```

Successful reply (200):

```json
{
  "url": "https://en.wikipedia.org/wiki/Web_scraping",
  "title": "Web scraping",
  "wordCount": 2140,
  "truncated": false,
  "summary": {
    "tldr": "Two or three sentence summary...",
    "points": ["Key point", "Key point", "Key point"],
    "readingTimeMinutes": 9,
    "provider": "Gemini",
    "model": "gemini-flash-lite-latest"
  }
}
```

If something goes wrong the reply has a normal HTTP error code and `{ "error": "message" }`, and the frontend shows that message.

## How the scraping works

1. The URL is checked first. Only `http` and `https` links are allowed, and links that point to localhost or private network addresses are refused, so the server cannot be used to reach internal machines. Redirects are followed by hand so every hop gets the same check.
2. The page is downloaded with a 10 second timeout and a 3 MB size limit.
3. cheerio removes scripts, styles, navigation bars, headers, footers, sidebars, forms and common ad or cookie blocks.
4. If the page has an `<article>` or `<main>` element, only that part is used. Then the text of headings, paragraphs, list items and quotes is collected line by line.
5. The text is cut to 12,000 characters so it stays within the free tier limits, then sent to Gemini with a prompt that asks for JSON (a short summary, 3 to 5 key points and the reading time).

The default model is `gemini-flash-lite-latest`. I tried the full Flash model first, but it was taking 30 to 40 seconds per request when busy, which is longer than Netlify allows a function to run. Flash-Lite replies in 1 to 2 seconds and the summaries are still good. You can pick another model with `GEMINI_MODEL` in `.env`. If Gemini fails and a Groq key is also set, the server tries Groq instead.

## Deploying

The live version is on Netlify. `netlify.toml` builds the React app into `frontend/dist`, and the two files in `netlify/functions` serve `/api/summarize` and `/api/health` by importing the same `handler.js` the Express server uses.

To deploy your own copy:

1. Push the repo to GitHub and import it in Netlify ("Add new project" then "Import an existing project"). The build settings are read from `netlify.toml`.
2. In Netlify, open **Project configuration, Environment variables** and add `GEMINI_API_KEY` with your key (scope must include Functions).
3. Trigger a deploy.

If you host the backend somewhere else (for example Render) and the frontend on Vercel, set `VITE_API_URL` in the frontend to the backend address, for example `VITE_API_URL=https://your-backend.onrender.com`.

## Limitations

1. It reads plain HTML only. Pages that build their content with JavaScript after loading (many single page apps) will usually return too little text, and the app says so.
2. Sites with strong bot protection (Cloudflare challenges, logins, paywalls) will block the request.
3. Very long pages are cut to the first 12,000 characters before summarising, and the card says "(first part)" when that happens.
4. The free Gemini tier has a per-minute limit, so many requests in a row can hit a "quota used up" message for a short while.

## Author

Rayhan Hameed, Chennai Institute of Technology
Portfolio: [rayhan-hameed-portfolio.netlify.app](https://rayhan-hameed-portfolio.netlify.app/)

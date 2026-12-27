# Halftone

A news reader that runs entirely on GitHub Pages. It gathers headlines from 14 outlets plus topic searches every 30 minutes, groups articles about the same event, and lets you compare how each outlet tells it. No server, API keys, ads or tracking.

Larger screens open on a mindmap of the day, with a classic front page one click away. Phones get a swipeable feed with full-screen section stories.

## Put it online

1. Push this folder to the `main` branch of a GitHub repository. On a free GitHub plan, Pages needs the repository to be public.
2. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open **Actions > Publish** and choose **Run workflow**. After about a minute the site is at `https://<user>.github.io/<repo>/`.

On a phone, use "Add to Home Screen" to install it as an app.

## Change the news

Edit `feeds.json`. Each feed has a source, a section and either an RSS or Atom `url` or a `search`, which follows a topic or company across all publishers through Google News. `drop` is an optional pattern for headlines to skip. A section can set `maxAgeHours` to keep slower news for longer. Pushing the change republishes the site. The Publish log lists every feed with its article count, or the reason it failed.

## Work on it locally

    npm ci
    npm run demo   # invented stories, works offline
    npm start      # real feeds
    npm test

Both servers run at http://localhost:4173.

## How it works

- `.github/workflows/publish.yml` runs on a schedule and on each push.
- `scripts/` fetches and parses the feeds, groups the stories and writes `dist/data/news.json`.
- `site/map.js` draws the mindmap; `site/art.js` prints the illustrations for stories without photos.
- `site/` is plain HTML, CSS and JavaScript with no build step or framework.

If a feed is down, its stories from the previous edition are kept. If every feed fails, nothing is published and the current edition stays online.

## Good to know

- GitHub pauses scheduled workflows in public repositories after 60 days without repository activity. It emails you first; one click in the Actions tab resumes them.
- Scheduled runs can start late when GitHub is busy.
- Only headlines, short summaries and image links from public feeds are shown, and every story links to its publisher. Check each publisher's feed terms before using this beyond personal reading.
- Saved stories, reading history and settings stay in your browser and don't sync between devices.
- Fonts: Schibsted Grotesk and Newsreader, under the SIL Open Font License (`site/fonts/LICENSE.txt`).

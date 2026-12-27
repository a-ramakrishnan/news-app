# Halftone

A news reader that runs entirely on GitHub Pages. It gathers headlines from 14 outlets every 30 minutes, groups articles about the same event, and lets you compare how each outlet tells it. No server, API keys, ads or tracking.

## Put it online

1. Push this folder to the `main` branch of a GitHub repository. On a free GitHub plan, Pages needs the repository to be public.
2. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open **Actions > Publish** and choose **Run workflow**. After about a minute the site is at `https://<user>.github.io/<repo>/`.

On a phone, use "Add to Home Screen" to install it as an app.

## Change the news

Edit `feeds.json`. Each feed has a source, a section and an RSS or Atom URL. Pushing the change republishes the site. The Publish log lists every feed with its article count, or the reason it failed.

## Work on it locally

    npm ci
    npm run demo   # invented stories, works offline
    npm start      # real feeds
    npm test

Both servers run at http://localhost:4173.

## How it works

- `.github/workflows/publish.yml` runs on a schedule and on each push.
- `scripts/` fetches and parses the feeds, groups the stories and writes `dist/data/news.json`.
- `site/` is plain HTML, CSS and JavaScript with no build step or framework.

If a feed is down, its stories from the previous edition are kept. If every feed fails, nothing is published and the current edition stays online.

## Good to know

- GitHub pauses scheduled workflows in public repositories after 60 days without repository activity. It emails you first; one click in the Actions tab resumes them.
- Scheduled runs can start late when GitHub is busy.
- Only headlines, short summaries and image links from public feeds are shown, and every story links to its publisher. Check each publisher's feed terms before using this beyond personal reading.
- Saved stories, reading history and settings stay in your browser and don't sync between devices.
- Fonts: Schibsted Grotesk and Newsreader, under the SIL Open Font License (`site/fonts/LICENSE.txt`).

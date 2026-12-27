# Halftone

**Read it here: https://a-ramakrishnan.github.io/news-app/**

> **For educational use only.** This is a personal, non-commercial project, made to learn about web design, news aggregation and data visualisation. Headlines, summaries, photos and names belong to their publishers. Halftone is not affiliated with or endorsed by any of them. Stories are collected, grouped and ranked automatically, so check the original article before relying on anything. Nothing here is professional advice.

A news reader that runs entirely on GitHub Pages. It gathers headlines from international and Indian outlets plus topic searches every 30 minutes, groups articles about the same event, and lets you compare how each outlet tells it. No server, API keys, ads or tracking.

## Interfaces

Switch at the top of the page or with keys 1 to 5. The last one you used opens next time.

1. **Standard**: a front page with sections. On phones it is a swipeable feed with full-screen section stories.
2. **Mindmap**: today in the middle, sections as branches, stories as leaves.
3. **Tag map**: where coverage is concentrated, by topic or on a world map.
4. **Player**: sections as playlists, read aloud by your browser's own voice.
5. **Tools**: five more ways to read the same news.
   - **Minutes**: pick 2, 5, 10 or 20 minutes and get stories that fit. Times are estimates, because feeds don't say how long an article is.
   - **Weight**: a front page whose blocks resize by press coverage, closeness to India or pace.
   - **Dial**: the last 24 hours as a clock, with an arc from each story's first article to its latest.
   - **Agree**: which names, places and figures each outlet mentions, and where figures differ. It compares headlines and summaries only and uses no AI.
   - **Thread**: a story's developments over days, folding away what you've read. History builds up from the day this was added and is kept for 45 days after a story's last update.

Browse by source to read one outlet at a time: use the link at the top, or select an outlet's name on any story.

Settings has light and dark mode, six fonts (Inter by default) and three text sizes.

## Put it online

1. Push this folder to the `main` branch of a GitHub repository. On a free GitHub plan, Pages needs the repository to be public.
2. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open **Actions > Publish** and choose **Run workflow**. After about a minute the site is at `https://<user>.github.io/<repo>/`.

On a phone, use "Add to Home Screen" to install it as an app.

## Add a source

In the app, open **Settings > Add a source**, enter a name, a web address and a category, then send the request GitHub shows you. A workflow finds the site's feed and checks that it opens, has recent articles and fits a category. If it passes, the source is added and the site republishes. If not, the reply says what is wrong; edit the request to try again. Only the repository owner's requests run.

To check without adding anything: **Actions > Add a source > Run workflow**.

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
- `site/map.js` draws the mindmap; `site/tags.js` finds topics and places; `site/player.js` reads stories aloud; `site/art.js` prints the illustrations for stories without photos.
- `site/` is plain HTML, CSS and JavaScript with no build step or framework.

If a feed is down, its stories from the previous edition are kept. If every feed fails, nothing is published and the current edition stays online.

## Good to know

- GitHub pauses scheduled workflows in public repositories after 60 days without repository activity. It emails you first; one click in the Actions tab resumes them.
- Scheduled runs can start late when GitHub is busy.
- Only headlines, short summaries and image links from public feeds are shown, and every story links to its publisher. An educational notice does not replace publishers' terms, so check them before using this beyond personal reading.
- Saved stories, reading history and settings stay in your browser and don't sync between devices.
- Fonts: Inter, Source Sans 3, Schibsted Grotesk and JetBrains Mono, under the SIL Open Font License (`site/fonts/LICENSE.txt`).

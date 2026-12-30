# Wiki Pulse

[![Checks](https://github.com/khubuluri/wiki-pulse/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/khubuluri/wiki-pulse/actions/workflows/checks.yml)

**See what people around the world are working on right now, one glowing trail at a time.**

When one person edits Wikipedia articles about several places, Wiki Pulse joins them with a glowing line and says what is going on: "Someone is working through cities in Poland. 6 articles in 5 minutes."

**[Open the app](https://khubuluri.github.io/wiki-pulse/)** · [What I measured and improved](docs/IMPROVEMENTS.md)

![The last 20 minutes of edits appear on a dark world map. A trail of cities in Poland is chosen, and then read from place to place.](docs/wiki-pulse.webp)

## What you can do

- **Watch** the last 20 minutes in 10 seconds, and then the live map.
- **Follow a trail** from place to place, with a short text and often a photo.
- **Open any dot,** even a single edit.

Trails also work with the keyboard alone, and motion can be switched off.

## How it works

Everything runs in the browser, without a backend or an API key.

```mermaid
flowchart LR
  recent["Wikipedia API<br>last 20 minutes"] --> edits[Edits]
  feed["Live feed<br>of all edits"] --> edits
  edits --> places["Places<br>confirmed by Wikidata"]
  places --> trails["Trails<br>3 or more places, one person"]
  facts["Wikidata<br>kinds and areas"] --> sentences[Sentences]
  trails --> sentences
  trails --> map[Map and list]
  sentences --> map
```

- **Editors' usernames are never shown.** Each one becomes a random ID as soon as it arrives.
- **A place needs coordinates in both its article and Wikidata.** Otherwise, companies and people get dots too. Georgian Wikipedia gives no coordinates, so there Wikidata alone decides.

Built with Angular 22 (zoneless), RxJS, strict TypeScript, SCSS and MapLibre GL.

## Angular architecture

- **Signals hold the state.** `computed` turns edits into trails, places and sentences, `linkedSignal` keeps what the visitor has opened, and `rxResource` loads the notes.
- **RxJS handles everything that takes time:** the live feed and its reconnects, collecting titles for one request, and a queue that sends at most 60 requests a minute, 3 at a time.
- **The trail logic is plain TypeScript.** It imports neither Angular nor MapLibre, so I can test it without a UI or a map. Services call it, and components show the result.
- **The map is redrawn only when something on it changes.** The signals for trails and places have an `equal` function that compares their contents. About 9 in 10 edits change neither.

## Going live without losing edits

The recent edits and the live feed come from two sources, so a feed that connects late could miss the edits in between. Now the feed starts 10 seconds before the loaded edits end, by Wikipedia's clock, and the revision ID removes duplicates. To test this, I delayed the feed by 8 seconds on purpose: the old version missed 17 of 145 edits, the new one none. Without the delay, neither missed any.

## Problems I found and measured

| Problem | Before | After | How I measured it |
|---|---|---|---|
| The first trail took too long to appear | Nearly 3 minutes | About 4 seconds | 10 simulated visits in an hour of live edits, then the app itself |
| Every edit redrew the map | 24% CPU | 10% CPU | Both versions side by side, without a graphics card |
| Wikidata was slow to say what the places are | 4.2 seconds | 2.7 seconds | Time to the first sentence, three runs side by side |
| Notes opened without their text, because the request limit was used up | 6 of 10 | 0 of 10 | Opening 10 trails, 4 seconds each |

## Tests

- **More than 400 unit tests** with Vitest.
- **13 end-to-end tests** with Playwright in Chrome, 11 also in WebKit, Safari's engine. A mock Wikipedia API and feed answer every request.
- **Accessibility checks** with axe-core on desktop, on a phone and in landscape.
- **Performance budgets** for bundle size, requests, map redraws and memory.

GitHub Actions runs all of them and ESLint on every push. I start publishing by hand, and it only goes ahead if they pass.

## Run it

With the Node version in `.nvmrc`:

```bash
npm install
npm start        # http://localhost:4200
npm test
```

The end-to-end tests need Chrome and WebKit:

```bash
npx playwright install --with-deps webkit
npm run e2e
```

## Known limits

- The live feed uses about 4 MB a minute while the tab is visible.
- Trails follow edits, so one person tidying many articles can look like a journey.
- About a third of the trails are too small to see without zooming in.
- Checked with one screen reader only, Narrator on Windows.

## Credits

- Article texts: [Wikipedia](https://www.wikipedia.org), under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Every text links to its article.
- Facts: [Wikidata](https://www.wikidata.org). Photos: [Wikimedia Commons](https://commons.wikimedia.org), credited in the app. This project is not connected to the Wikimedia Foundation.
- Map: [OpenFreeMap](https://openfreemap.org), with data from [OpenStreetMap](https://www.openstreetmap.org/copyright).
- Photos in the recording: [Lublin](https://commons.wikimedia.org/wiki/File:Lublin_Panorama.jpg) by Kanion ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)), [Świdnica](https://commons.wikimedia.org/wiki/File:Ratusz_w_%C5%9Awidnicy_z_drona.jpg) by Kateryna Baiduzha ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) and [Częstochowa](https://commons.wikimedia.org/wiki/File:Cz%C4%99stochowa_klasztor_Jasna_G%C3%B3ra-2162.jpg) by Jerzy Szota ([CC BY-SA 3.0 PL](https://creativecommons.org/licenses/by-sa/3.0/pl/)).
- Fonts: Newsreader and IM Fell English, under the SIL Open Font License.

## License

The code is under the [MIT License](LICENSE). Texts and photos keep their own licences.

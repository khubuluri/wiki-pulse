# Wiki Pulse plan

**Status:** Phase 6 (Release) · next task: README

## Goal
"See what people around the world are working on right now, one glowing trail at a time."

Live Wikipedia edits appear on a dark map. When one person edits several places, a glowing line joins them, with a sentence such as "Someone is updating lighthouses in Portugal. 10 places in 51 minutes."

The project should show strong Angular, data handling, design and testing.

## Decisions and reasons
- **Browser only, free APIs, no data saved.** Free to host, and nothing to run or secure. The only thing kept, in the visitor's own browser, is whether they turned motion off.
- **A trail is one editor, 3+ different places, with no gap over 15 minutes.** Two places gave more trails, but weaker ones.
- **Trails fade after 15 minutes without a new place,** so the map shows what is happening now. Only what somebody is looking at stays longer. Editing the same place again does not count, for joining or for fading.
- **A place needs coordinates in both its article and its Wikidata entry.** Otherwise companies and people get dots: in one test, 25 of 232 places. A few real ones, such as a barracks, are lost too. If Wikidata fails, places are shown unchecked.
- **Load the last 20 minutes on opening,** with edits and coordinates in one query per language. Without it, the first trail takes nearly 3 minutes.
- **Then follow the live feed.** Edits are matched by language and revision ID, so none are missed or counted twice.
- **At most 60 API calls in any minute, 3 at a time.** Wikipedia allows browsers 200 a minute, but that limit is new and may change.
- **Usernames become random IDs as soon as they arrive.** They are public, but we never show, log or store them, and swapping them means we cannot do it by accident. API replies are not cached by the browser. Edits without a visible username are skipped for trails only.
- **In quiet hours, show earlier trails too.** If fewer than 4 trails are lit after the reveal, load the 20 minutes before, once, and keep trails for 35 minutes instead of 15. The label says "Quiet hour". It ends when 4 trails are lit by the normal rule. On 23 December at 03:00 UTC there were 0 trails, and 10 when looking back 40 minutes. It costs about 12 extra requests, only in quiet hours.
- **The app does not send the repo address with its requests.** Wikipedia encourages that but does not require it, and it makes the browser send an extra permission request before every call: about 58 a minute instead of 29. Browsers already tell Wikipedia which site a call comes from.
- **Loaded edits are revealed over about 10 seconds,** in the order they happened, so visitors see trails form instead of a finished picture. A label says "Last 20 minutes" until it is live. In one test, loading only 5 minutes gave no trails, 10 gave 4 and 20 gave 12.
- **Old edits are forgotten.** Once a minute, edits older than 25 minutes are dropped, or 45 in a quiet hour. Edits at places stay while their editor keeps editing places, so a trail is never shortened.
- **The map is drawn again only when something on it changes.** About 9 in 10 edits are not at a place and change nothing. Skipping them more than halved the processor use.
- **Kinds and countries come from Wikidata's new query service** (`query-next.wikidata.org`). The old one closes in June 2027. One request of 7 KB covered all 327 places of an hour's trails in 1.4 seconds, where the normal API needs 58 KB for 50 places and gives no names. Its final request limits are announced for January 2027.
- **A sentence names the smallest area that fits:** a part of a country, a country or two, a region such as the Benelux, then a continent or two. Regions follow the United Nations, with common names added. Parts of countries come from Wikidata, in the same request as the kinds. Where two countries claim a part, neither is named.
- **Our own list of 95 kinds,** such as church, village and stadium, each with its plural. Wikidata's own names are often unusable in a sentence, such as "single entity of population".
- **The main branch is `main`.**
- **Trail logic is plain TypeScript,** so it can be tested without Angular or a map.
- **11 languages:** the 10 Wikipedias with the most human edits, plus Georgian. Ten more languages added only 8% more places.

## Phase 1: Trails
Branch: `phase-1-trails`

- [x] **1.1 Linter.** Add angular-eslint and `npm run lint`.
  - Done: lint, tests and build all pass.
- [x] **1.2 Trail logic.** Plain functions that turn placed edits and the current time into trails.
  - Done: tests cover 3 places, the same place twice, a 15-minute gap, fading, duplicates and edits arriving out of order.
- [x] **1.3 Private editors.** Read the editor and revision ID, and swap the username for a random ID straight away.
  - Done: a test proves no username leaves that one function.
- [x] **1.4 Request budget.** One shared queue for all API calls: 60 in any minute, 3 at a time, a 10-second limit, and a pause for Retry-After.
  - Done: tests prove each limit. It replaces today's one call every 1.25 seconds, which would take over 30 seconds to load the page.
- [x] **1.5 Load the last 20 minutes.** One query per language, following "more results" links.
  - Done: tests cover several pages of results, and one language failing without losing the others.
  - Check by eye: the map fills with dots within a few seconds of opening.
- [x] **1.6 Draw trails, simply.** In small steps, each tried by hand before the next.
  - [x] **1.6a Lines.** A plain line through each trail's places in time order, each trail in its own colour. Places outside a trail are faint grey dots.
    - Done: tests cover growing, and lines that cross the Pacific the short way.
    - Check by eye: about 10 trails are visible on the world map, and no line crosses the whole map by mistake. A few wrong dots, such as companies, are expected until 1.7.
  - [x] **1.6b Disappearing.** Trails and dots leave the map after 15 minutes without a new place, measured from the newest edit, so a visitor's wrong clock does not matter.
  - [x] **1.6c Reveal.** Loaded edits play in order over about 10 seconds, labelled "Last 20 minutes", then "Live".
    - Check by eye: if it feels like too much at once, try loading 10 minutes instead of 20.
  - [x] **1.6d One line at a time.** All lines together were a tangle, so the map shows only coloured dots. Pointing at or tapping a dot shows that trail's line, gives its dots a soft glow, and dims the rest.
  - [x] **1.6e Automatic highlight.** While nobody touches the map, one trail lights up for a few seconds, then the next.
  - [x] **1.6f Zoom to a trail.** Clicking a trail moves the map smoothly to fit it, so that a small one, such as a few streets in Paris, becomes readable. Clicking an empty part goes back to the world.
    - Check by eye: try a tiny trail and one that crosses the world.
  - The temporary side panel stays until Phase 2, where it becomes the list of trails.
- [x] **1.7 Wikidata check.** Confirm coordinates in batches of 50, for loaded and live places.
  - Done: an article with coordinates but none in Wikidata gets no dot and joins no trail.
- [x] **1.8 Join the live feed.** Start it a few seconds before the loaded edits end, and drop repeats.
  - Done: tests prove no gap and no duplicate at the join.
  - Check by eye: at least one trail grows within 5 minutes.
- [x] **1.9 Recover the feed.** Reconnect after drops, server errors and 30 seconds of silence, and show "Live" or "Reconnecting…".
  - When the tab has been hidden for a minute, pause the feed. On return, and after long drops, load the last 20 minutes again and join the feed there, as on opening.
  - Done: tests cover each case. Edits missed during a drop or a pause are recovered, with no duplicates.
  - Check by eye: turn Wi-Fi off for 20 seconds, then on. Switch to another tab for 2 minutes, then return. Both times the status recovers and the trails are up to date.
- [x] **1.10 Quiet hours.** If fewer than 4 trails are lit after the reveal, load the 20 minutes before, once, and keep trails for 35 minutes.
  - Done: tests cover 3 and 4 trails, loading only once, trails leaving after 35 minutes, and the quiet hour ending.
  - Check by eye: with a test setting that forces a quiet hour, the label changes and more trails appear.
- [x] **1.11 Confirm the numbers in the app.** Loading time, requests, download size, trails lit, and memory.
  - Done: measured on 24 December in a test browser without a graphics card, so processor use is probably lower on a normal computer.
  - 30-minute run: first trail after 3.3 seconds, live after 11.7, 9 to 14 trails lit, at most 40 requests in any minute. The feed was cut twice and recovered both times. No console errors.
  - Download: 0.9 MB for the app and the map, 0.3 MB from the API, and 114 MB from the feed in 30 minutes.
  - Memory: 10.1 to 11.4 MB. It still rises by about 2 MB an hour, probably because article names are kept so that none is looked up twice, and editor IDs so that the same person is recognised.
  - Processor use follows how many edits arrive, not how long the page is open. It was 16 to 26% in that run. Drawing the map only when it changes came after it: 24% before and 10% after, in a 1-minute run of both versions side by side.

**Phase 1 is done when** opening the page shows trails within about 5 seconds, they grow live, and it runs for 30 minutes without errors or clearly rising memory.

## Phase 2: Sentences
Branch: `phase-2-sentences`

Measured on 25 December, on the 40 trails of one hour: 17 had a clear theme and one country, 2 only a theme, 13 only a country and 8 neither. So more than half of all sentences will be plain ones, and they have to read well too. A theme here means that at least 60% of the places are of one kind.

- [x] **2.1 Know the places.** Fetch the kind and country of every place in a trail from Wikidata's query service. Only for trails, each place once, through the shared request limit.
  - Done: tests cover batches, places that are already known, an unknown kind or country, and the service failing.
  - Check by eye: the side panel shows the kind and country of each place.
- [x] **2.2 Find the theme.** Plain functions that say what the places of a trail have in common: a kind, a country, both or neither.
  - At least 60% of the places have to fit, and at least three. Kind and country have to fit the same places. It says "mostly" when it is not all of them.
  - The kind that covers the most places wins. Vague ones, such as "building", are only used when they fit every place and nothing better does.
  - On 42 trails of one hour on 26 December: 14 had a clear kind and a country, 9 a vague kind and a country, 10 only a country and 9 neither.
  - Done: tests cover mixed trails, ties, several countries and unknown places.
  - Check on real data: the theme of every trail of the last hour, next to its places.
- [x] **2.3 Write the sentence.** Templates with correct plurals and country names, such as "the Netherlands". If only most places fit, the sentence says so. It must be clear that somebody is editing articles, not repairing lighthouses.
  - Two wordings. In the list: "Railway stations in Japan · 6 places in 10 minutes". For a trail that stands alone: "Someone is working through railway stations in Japan. 6 articles in 10 minutes."
  - Municipalities are called "towns and villages". Administrative areas without a better name are just "places".
  - Done: tests cover one of each kind of sentence, and every kind has a plural.
  - Check by eye: read 20 real sentences aloud, before anything is built around them. Compare two or three wordings.
- [x] **2.4 The live list.** It replaces the temporary side panel, under the heading "Right now, someone is editing articles about…". Specific sentences come first, and each has its trail's colour. Sentences grow and leave with their trails, without jumping around while someone reads.
  - Check by eye: watch it for five minutes.
- [x] **2.5 Connect the list and the map.** Clicking a sentence flies to its trail. Pointing at either one highlights both. The highlighted trail's full sentence appears as a caption on the map.
  - [x] First: the map stopped switching between trails by itself, because any mouse signal paused it, even from a mouse that lay still. Now only clicks, taps, scrolling and keys do.
  - Trails light up by themselves in the order of the list. Small ones get a turn too, because the caption says what they are.
  - Done: tests cover both directions, the keyboard, and a trail that disappears while selected.
- [x] **2.6 Confirm the numbers.** Requests, time until the first sentence, and the share of specific sentences.
  - At most 50 requests in any minute, in a run of 100 seconds.
  - First sentence after 4.7, 6.6 and 6.9 seconds in three runs. Wikidata's answer alone took between 0.4 and 2.5 seconds.
  - 147 trails at 12 moments on 10, 15 and 19 December, at four times of day: 49% name a kind of place, 32% only a country, and 19% neither. It varies a lot, from 4 of 6 to 6 of 18.
  - 22 sentences compared with their places: all of them true. "Countries across 6 countries" was found on the way and fixed.

**Phase 2 is done when** every sentence is true and reads naturally: 20 real ones, read aloud and compared with their places.

## Phase 3: Design
Branch: `phase-3-design`

- [x] **3.1 Choose a direction.** Several looks of the whole page in the running app, with live data and a temporary switch between them. They differ in colour, type and mood, not only in shades.
  - Chosen: a calm night atlas. Midnight blue, thin gold coastlines, old lettering, and nothing around it: no grid, no frames, and no names on the view of the world.
  - Places are plain dots that turn into lights when their trail is lit. Stars, rings and crosses were tried and rejected.
  - Also tried and removed: a departure board, a green old atlas, and a full star atlas, which was too much at once.
- [x] **3.2 The page.** The chosen look for the header, the list, the caption and the status label, plus the icon and title of the browser tab. Fonts come with the app, not from another company's server.
  - The header says how many edits people made in the last 20 minutes, and in how many languages. It is the only place that tells a stranger this is Wikipedia.
  - Measured: all text has a contrast of at least 5.0 against its background, and WCAG AA asks for 4.5. The weak spot is the caption on top of a bright dot, where only its shadow helps.
- [x] **3.3 The map.** Our own map style, with fewer borders, roads and labels, so that the trails are the brightest thing on it.
  - Roads are thin and appear step by step: motorways, then main roads, then streets with their names. Later and fewer looked too empty.
  - No borders at sea, no railways or footpaths. Only countries are written in capitals.
  - Names come from OpenStreetMap, so a few look odd. The map service offers only one font.
  - Check by eye: the world, a country and a street, each with a lit trail.
- [x] **3.4 The trails.** Curved lines, and a glow that stays clear when many places are close together. Before, 30 towns in one region melted into a single blob.
  - [x] Curves that always bend to the same side, so there and back are two lines.
  - [x] Lights and lines that shrink with the space between places. A tiny trail shines as one full light.
  - [x] New trail colours: the most vivid version of each hue or a lighter one, because darker ones looked dull.
  - [x] Every line and light decides for itself, so the few places far away from a crowd, and the long lines to them, stay clear. Dropping far places instead would be untrue.
  - Done: tests cover the curves, also across the Pacific. Check by eye: a trail of 30 places, one of 3, and one across the world.
- [x] **3.5 The animation switch.** On by default, and the browser remembers the visitor's choice. It comes before new motion, so that every animation obeys it from the start.
  - Done: tests cover the default, the remembered choice, blocked storage, and flying to a trail and back.
- [x] **3.6 Motion.** New places appear as a small pulse, the highlight fades in softly, and places fade out when they leave.
  - [x] The highlight fades: one trail goes out while the next one lights up, on the map, in the list and in the sentence.
  - [x] New places light up once, large in a trail and as a small spark for a single edit. Only places edited within the last minute count as new.
  - [x] Trails take turns again 20 seconds after somebody used the map or looked at a trail, instead of 10.
  - [x] Trails and single edits fade out once, in about 2 seconds. This replaces ten small steps over the last 3 minutes: dimmed dots look as if they cannot be clicked, and an opened card will keep its dot longer.
  - Done: processor use is measured before and after, side by side. The page is busy 4.5% of the time instead of 2.7%, and the whole browser uses 34% of one processor core instead of 13%, because the map is drawn again for every step of the highlight's fade. The motion switch turns this off.
- [x] **3.7 When something is missing.** Clear messages while loading, without any trails, without a connection, and when the map cannot load or the browser cannot draw it.
  - Done: each one was seen in the running app, not only in tests. The map can be loaded again with a button, and does so by itself when the connection returns. Without a map, the list keeps working. The map shows in its own colours from the first moment.
- [x] **3.8 Phone and keyboard.** A layout made for phones, and everything reachable by keyboard in a sensible order.
  - [x] The list is beside the map when the page is wider than high, and below it when it is upright. Turning a phone keeps the place on the map
  - [x] Lines are high enough for a finger on touch screens
  - [x] Tab reaches the trails before the map, Escape closes a chosen trail, and the focus can always be seen
  - Done: checked at seven screen sizes and in the browser's phone view. A real iPhone comes in Phase 6, because Safari was not tested yet.

**Phase 3 is done when** it works by keyboard and on a phone. **Check by eye:** it looks like its own product, not a demo.

## Phase 4: Follow a trail
Click any dot, and a card shows a picture, the title and a short summary of the place that was edited. In a trail, next and back move the camera from place to place.

Branch: `phase-4-cards`

- [x] Measure how many single edits have a description, a summary and a picture. All dots on the map at one moment, 162 places in trails and 118 single edits:

  | | Trails | Single edits |
  |---|---|---|
  | A few words in English on Wikidata | 98% | 94% |
  | An English article with an introduction | 85% | 85% |
  | No English text at all | 2% | 6% |
  | A photo, in the English or the edited article | 94% | 77% |
  | Only a map, a flag or a coat of arms | 3% | about 14% |

  - Photos and drawings were told apart by their file names, so those two lines are estimates. An earlier sample of 199 trail places had fewer pictures: 66%, in English articles only.
  - The text comes from the English article. Without one, the card shows the introduction of the edited article in its own language, with a note that there is no English article. All 280 places had one of the two. The few English words from Wikidata stand above it.
  - The picture comes from the English article, then from the edited one, without maps, flags and coats of arms. Its credit names the author and the licence, and links to the photo's own page. That is the one exception to the rule about usernames: the authors published their photo under that name, and most licences ask for it. It says nothing about who is editing, and is never stored or logged. The card also has to look good without a picture.
  - Wikipedia refused some of the requests of this measurement and asked to wait 5 to 42 seconds. So a card loads when it is opened, and not for every dot in advance.
- [x] Load the short description, two sentences and a picture for one place, through the shared request limit
  - Only when a card is opened. Pointing at a dot loads nothing.
  - Cards come before the background work, which may use 45 of our 60 requests a minute. Before, some cards waited 10 seconds or more in the first minute. Now the text takes about 0.4 seconds.
- [x] Choose the card's look: five designs in the running app, with real places and a temporary switch between them, after looking at how others do it. They follow the look of the map: calm, old lettering, thin gold lines, and nothing around it. Each is also tried without a picture and with a text in another language. For the computer only
  - [x] Where it goes: at the left edge of the map, only as high as its text, and joined to its dot by a thin line. Six rough sketches were compared, and the last two also with real data. Beside the dot, the note covered the middle of the map and changed sides while following a trail. A strip was too plain, a full column too empty, and text on top of a photo cannot be read when the photo is bright.
  - [x] How it looks: like an entry in the index of an atlas, with a double gold line, the position and a large first letter. The photo stands below the words and fades into the dark, so the words stay still while it loads, and there is no gap without one. Also tried: an engraving, a framed plate, a museum label, and a large photo on top.
  - Back and Next stand at the top, so that they stay in place however long the text is.
- [x] Two faults in the texts: a note such as "for other monasteries, see…" is not a description, and some pronunciations in brackets are still there
  - In 753 real introductions, 63 had a pronunciation or what was left of one, and now none. Names in other languages stay. Before, 23 of them were lost with the bracket.
- [x] The card for every dot, also for single edits, with the time and the language of the edit, a link to the article, and credit for the text and the picture as their licences ask. The map does not fly to a single edit
  - It only moves aside if the card would cover the dot, and back when the card closes, unless the visitor has moved it.
  - Choosing a trail in the list still shows the whole trail first. A button below its sentence opens the first place.
- [x] Sentences with better places, such as "Schools in Massachusetts, United States" or "Places, mostly in Central Europe", instead of "across 5 countries"
  - On 124 trails from eight different times, 50 name a part of a country, and 15 a region or a continent. Before, 27 named no country at all.
  - It costs no extra requests, and the first sentence comes sooner: after about 2.7 seconds instead of 4.2.
- [x] Dots that are easy to choose: the nearest one is taken, with more reach on touch screens, and pointing at one shows its name
  - The name is in the language of the edited article. English names would need more requests, and the original ones have their own charm.
- [x] An open card keeps its dot or trail on the map, and for one more minute after closing. Only the last one opened gets that minute
  - A chosen trail counts too, because the map would otherwise fly away from it. This never shortens the usual 15 minutes.
- [x] Next and back, with mouse, touch and keyboard. Short hops glide; long jumps zoom out and back in. Any touch of the map stops it. Without animations, it jumps
  - The opened place loads first. After the first press of Next, the next 5 load as one group, and 5 more when 2 are left. Photos only for the next 2, because they are the heaviest part. Going back loads nothing again.
  - A trail of 14 places takes 13 requests instead of 42, and after the first place the text is there at once.
- [x] A trail that grows while somebody is reading it
  - The text and the map stay still. The new number glows for a moment, and so does Next if there was no next place before.
- [x] Trails can be read with the keyboard alone, and the focus never gets lost
  - → also starts a chosen trail, so that one key does the whole trip. While the map itself is selected, → still moves the map. The button that starts a trail is also the next stop after the chosen trail in the list, because screen readers often keep the arrow keys for themselves.
  - Opened by keyboard, the note gets the focus, so that screen readers read it out. Closing it returns to the trail in the list.
  - Single edits are only for the mouse and touch.
  - No shortcuts with letters. They get in the way of screen readers and voice control.
- [x] The card on phones
  - Upright, it covers the list and the lower part of the map. A strip of the map stays free for the dot, so the card never covers all of it. With the phone on its side, it takes the place of the list.
  - Three designs were compared at phone size. Below an unchanged map, the photo could only be seen after scrolling, and a small card on a full map had room for three lines of text.
  - On small screens, the button that starts a trail is in the list, because the sentence already takes much of the map.

**Done when** a stranger can read a whole trail on a phone. **Check by eye:** a short trail, a long one and one across the world. If it makes you dizzy, it is too fast. Some places are sad, such as the site of a plane crash, so the words stay plain.

## Phase 5: Quality
Branch: `phase-5-quality`

- [x] Loading ahead leaves requests for opened notes. Whoever hopped between trails used up the 60 requests of a minute after about four notes, and the next ones had no text
  - The next places only load once somebody presses Next. Before, 6 of 10 notes had no text when hopping, and now all have one. In a trail, only the second place takes a moment.
- [x] GitHub Actions: lint, tests and build on every push
  - Done: the first run passed in 47 seconds.
- [x] Playwright tests with a fake feed and API: open, trail grows, click a sentence, feed drops
  - Done: six tests in Chrome, also for a short drop and for clicking dots. They run in 23 seconds with `npm run e2e`, and on GitHub with every push.
- [x] Automatic accessibility checks
  - Done: no problems on a wide screen, a phone and a phone on its side. Two more browser tests go through a trail with only the keyboard, and by touch on a phone.
- [x] Performance budget for loading, smoothness and memory
  - The build stops above 450 kB of code to start (now 414) or 1.15 MB for the map (now 1.04). Browser tests stop at more than 13 requests on opening, a resting map that keeps redrawing, or memory that grows by 0.4 MB in 25 minutes (now 0.02).
  - Without limits: frames per second and seconds to load, because they depend on the computer.

**Done when** all checks pass on GitHub.

## Phase 6: Release
- [x] Browser tests in Safari's engine too
  - Done: all 11 passed at the first try, without a change to the app. It is the engine of every browser on an iPhone, but not a real phone. The performance tests stay in Chrome, the only one that can measure memory.
- [ ] GitHub Pages
- [ ] One manual pass with a screen reader, moved here from Phase 5
- [ ] Check by eye on a real iPhone, held both ways: the layout, moving the map with the fingers, and Safari itself. The published page has the secure address that this needs
- [ ] README with a GIF, the main decisions, known limits, and a link to `docs/IMPROVEMENTS.md`

**Done when** a stranger can open the link and understand it in 10 seconds.

## Phase 7: Globe
- [ ] Try MapLibre's own globe view before considering another library
- [ ] Toggle that keeps the same trails and selection

**Done when** switching is smooth on a phone. First thing to drop if time is short.

## Later
- AI that words the sentences. Only if the templates turn out dull in 2.3. It would get the facts we already found and could only choose words, never add facts. The open question is where it runs: a key in the browser is public, so it needs a small server or an AI built into the browser
- Clicking a place to see its name in every language
- A second link in the note to the edited article itself, such as "Read in Polish"
- Asking the API for new edits every 20–30 seconds instead of using the feed, to save data on phones

## Known limits
- The feed is not compressed: about 4 MB a minute while the tab is visible.
- The quick Wikidata check misses about 4 in 100 valid places.
- About a third of trails are too small to see without zooming in.
- Trails follow edits, so one person tidying many articles can look like a journey.
- Trail numbers come from a few days in December. Quiet hours were measured on one night only, and no real one has been seen in the app yet.
- The new Wikidata query service is a month old, and its limits may change. Without it, sentences only say how many places and how long.
- OpenFreeMap and Wikimedia are free services with no uptime guarantee.

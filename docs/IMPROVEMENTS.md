# Improvements

Problems found while building Wiki Pulse, how they were fixed, and what changed. The numbers come from real Wikipedia edits. Processor use was measured in a test browser without a graphics card, so it is probably lower on a normal computer. The newest comes first.

| Improvement | Before | After |
|---|---|---|
| [Show places edited in Georgian](#show-places-edited-in-georgian) | No dots or trails | A trail of 73 places |
| [Say less to screen readers](#say-less-to-screen-readers) | 239 characters at each place | 60 |
| [Get over a short failure on opening](#get-over-a-short-failure-on-opening) | No trails within 24 seconds | The first after 10.7 seconds |
| [Load ahead only for those who follow](#load-ahead-only-for-those-who-follow) | 6 of 10 notes without text | 0 of 10 |
| [Take out only the pronunciation](#take-out-only-the-pronunciation) | 63 of 753 texts faulty | 0 found |
| [Load the next places ahead](#load-the-next-places-ahead) | Up to 0.9 seconds for each text, or more than 8 | At once |
| [Ask Wikidata a faster question](#ask-wikidata-a-faster-question) | 4.2 seconds to the first sentence | 2.7 seconds |
| [Recover after opening offline](#recover-after-opening-offline) | 28 seconds to the first trails | 3 to 4 seconds |
| [Keep the lights of a trail apart](#keep-the-lights-of-a-trail-apart) | 27 towns seen as 1 light | 9 lights |
| [Keep the trails lighting up](#keep-the-trails-lighting-up) | None lit while the mouse sent signals | A new one every 5 seconds |
| [Redraw the map only on changes](#redraw-the-map-only-on-changes) | 24% processor use | 10% |
| [Forget old edits](#forget-old-edits) | 6,480 edits in memory | 2,800 |
| [Look further back in quiet hours](#look-further-back-in-quiet-hours) | 0 trails | 10 trails |
| [Recover from a lost connection](#recover-from-a-lost-connection) | Edits could be lost | 0 of 273 lost |
| [Join the live feed without a gap](#join-the-live-feed-without-a-gap) | 17 of 145 edits missed | 0 missed |
| [Check places with Wikidata](#check-places-with-wikidata) | 25 of 232 dots were not places | Left out |
| [Load the last 20 minutes on opening](#load-the-last-20-minutes-on-opening) | Nearly 3 minutes to the first trail | About 4 seconds |

## Show places edited in Georgian
*30 December 2026*

- **Problem:** the app follows Georgian Wikipedia, but no place edited there ever appeared on the map. Nothing reported an error, so I only noticed it when I looked for a trail through Georgia.
- **Cause:** the app asks each Wikipedia for the coordinates of its articles. The Georgian one shows them on the page, but its API gives none: within 10 km of Tbilisi, it knows 0 articles, and the English one 173.
- **Fix:** every place is checked with Wikidata anyway, and that answer has coordinates too. For Georgian articles, the app now uses those.
- **Result:** I replayed the Georgian edits of one evening in both versions. The old one showed no trail from them, and the new one a trail of 73 places, for 28 requests on opening instead of 25. With the few Georgian edits of a normal moment, both needed 34.
- **What it does not solve:** without coordinates in the article, there is only one check instead of two. Of 300 recently edited Georgian articles, 92 would get a dot, and 7 of those are not places: five conferences, a battle and a football club.

## Say less to screen readers
*30 December 2026*

- **Problem:** with a screen reader, following a trail was tiring. It read out far too much at every place.
- **Cause:** the whole note was marked as something to announce, with its title, description, coordinates and text. The automatic accessibility checks found nothing wrong with that. I only noticed it by listening to Narrator, the screen reader of Windows.
- **Fix:** only one short line is announced, such as "Olton, Texas, City in Texas, United States, 2 of 16". The text is still in the note for those who want to read on.
- **Result:** in 12 places opened one after another, the whole note had 239 characters on average. The announced lines have about 60.
- **What it does not solve:** I only tested Narrator. Other screen readers may behave differently.

## Get over a short failure on opening
*30 December 2026*

- **Problem:** sometimes the recent edits of one language, usually English, were missing after opening the app. If every language failed, the map started empty, although it said "Live".
- **Cause:** after a failure, the app tried once more, but at once. If the connection was gone for a moment, the second try failed too, and the app gave up on that language.
- **Fix:** it waits one second before the second try, and three more before a third. A normal opening needs no more requests than before.
- **Result:** I made requests fail on purpose, with both versions side by side. When everything failed for 2 seconds, the old version showed no trails within 24 seconds, and the new one showed the first after 10.7. When only English failed for 2 seconds, the old version had 2,011 edits, and the new one 3,314. Without a failure, both took about 7 seconds. All these times are longer than usual, because two test browsers shared one computer.
- **What I could not find out:** why the requests had failed in the first place. In six more openings, all 168 requests worked.
- **What it does not solve:** if the requests fail for longer than about 4 seconds while the live feed works, the map still starts empty.

## Load ahead only for those who follow
*29 December 2026*

- **Problem:** after opening four trails one after another, the notes had no text any more, for up to 40 seconds.
- **Cause:** my own [improvement](#load-the-next-places-ahead) from the same day. Opening a note also loaded the next places of its trail. That saves requests for somebody who follows the trail, but it took about 7 requests instead of 2 or 3 for somebody who only had a look. Opening the app takes about 24, so the limit of 60 a minute was soon reached. I had only tested following one trail.
- **Fix:** the next places load once somebody presses Next.
- **Also tried:** loading ahead on opening while at least 20 requests are left. With that, 2 of 10 notes still had no text.
- **What went wrong on the way:** in the first version, every place counted as a new trail. Hopping was fine, but in a trail the places loaded one by one, and the text stopped after nine. Measuring both ways showed it.
- **Result:** hopping through 10 trails, with 4 seconds for each: all 10 notes had their text, after 0.2 to 1.1 seconds. Before, 6 had none. In a trail of 14 places, the text is still there at once from the third place on, and the second takes 0.4 seconds.
- **What it does not solve:** the limit is still there, so opening very many notes within a minute can still use it up.

## Take out only the pronunciation
*29 December 2026*

- **Problem:** some texts began like "Durham ( DURR-əm, locally ) is…" or "Nueva York (en inglés: ), …".
- **Cause:** the app only looked for the word "pronunciation" in a bracket, and then deleted the whole bracket. Most brackets don't have that word, and Wikipedia often takes out the sounds but leaves the words around them. Useful names, such as "German: Kuttenberg", were lost too.
- **Fix:** the bracket is split into its parts, and only those about the pronunciation go, in all languages of the app. A sentence also counts as finished only once its brackets are closed.
- **Result:** in 753 introductions of articles edited that day, 63 were faulty before, and the same check now finds none. In 23 texts, a bracket with a useful name came back.
- **What it does not solve:** mistakes in the article itself, such as a bracket that is never closed.

## Load the next places ahead
*29 December 2026*

- **Problem:** going through a trail meant waiting at every place, and in a long trail some places took more than 8 seconds.
- **Cause:** every place was loaded only when it was opened, with up to three requests of its own: the article, its English version and the photo's licence. A trail of 14 places could use up most of the app's limit of 60 requests a minute, which most likely caused the long waits.
- **Fix:** after the opened place, the next five are loaded together, and five more when only two are left. What is asked at the same moment, in the same way, leaves as one request. The photos of the next two places are fetched too.
- **Result:** old and new version side by side, on the same trail of 14 places, with 2.5 seconds for each: 13 requests instead of 42. The text of every place after the first was there at once, instead of after 0.4 to 0.9 seconds, and none was missing. Before, two had not appeared after 8 seconds. Asking for five places took about as long as asking for one, roughly 0.2 seconds.
- **What it does not solve:** the first place still takes about half a second. In a quick run, with 0.7 seconds for each place, one early photo was half a second late. Places before the opened one are not loaded ahead.

## Ask Wikidata a faster question
*29 December 2026*

- **Problem:** I wanted sentences to name smaller areas, such as Bavaria instead of Germany. Adding them to the question that the app asks Wikidata about each group of places took 7.8 seconds instead of 2.4.
- **First idea, dropped:** asking for the areas in a second request. That was fast, but it would have added a request for every group of places, for as long as the page is open.
- **Cause:** the question named the places once, and then combined several searches. Wikidata probably ran each search over far more entries than those places. The old question had the same fault, so it was slow too.
- **Fix:** each part of the question names the places itself.
- **What went wrong on the way:** the first comparison looked even better, but Wikidata had refused every question, and all sentences said "Various places". Angular does not encode semicolons in addresses, and the question was cut off at one. It has none now, and a test keeps it that way.
- **Result:** with the areas included, most answers take 0.3 to 0.8 seconds instead of about 2.1. In three runs with both versions side by side, the first sentence appeared after 2.6 to 2.8 seconds instead of 4.1 to 4.3. The number of requests stayed the same.

## Recover after opening offline
*28 December 2026*

- **Problem:** when the app was opened without a connection, it took a long time to notice that the connection was back.
- **Cause:** a dropped live feed is left to the browser, which reconnects and continues where it was. That is right after a short drop. But a feed that never connected has nothing to continue from, and the app waited for it until its limit of 30 seconds of silence.
- **Fix:** if the feed has never connected, the app starts over by itself: it loads the last 20 minutes again and then joins the feed. It does so as soon as the browser reports a connection.
- **Result:** the connection was simulated as missing for the first 14 seconds. The first trails then appeared 28 seconds after it returned before the fix, and 4.3 and 2.8 seconds after it in two runs with the fix.
- **What it does not solve:** if the browser believes it is online, for example on Wi-Fi without internet, nothing reports the return. The app then only tries again after a wait that grows up to a minute.

## Keep the lights of a trail apart
*28 December 2026*

- **Problem:** the places of a lit trail glow. When many are close together, the glows melted into one blob, such as 27 towns in the north of France.
- **Cause:** every light had the same size on the screen, however little space there was between them.
- **Fix:** the map knows how much space there is around each place, and makes lights and lines smaller when there is less of it on the screen. Places in a crowd share one size, and only a place far away from the others gets a larger light.
- **What did not work:**
  - A size for each place on its own looked random, because two neighbouring towns shrank while the rest stayed large.
  - One size for the whole trail made far places and the long lines to them too faint, because the crowd decided for them.
  - Trails too small to see any detail nearly vanished when they lit up, so those now shine as one full light.
- **Result:** live trails were drawn both ways on the same map, and the separate lights counted.
  - Dense trails gain the most: two zoom steps out from where it opens, a trail of 27 towns went from 1 light to 9. In all nine trails of that sample, 39 of 66 places could be told apart instead of 30.
  - Small trails gain little. In a later sample of eight trails, the largest with 13 places, it was 30 of 42 both before and after, and 20 instead of 17 four steps out.
  - The first sample was measured before far places got larger lights. On the second one, that change made a difference of one light at most.

## Keep the trails lighting up
*26 December 2026*

- **Problem:** trails should light up one after another by themselves. Sometimes one lit up for a moment, went out, and nothing followed.
- **First guess, and it was wrong:** that a clicked trail stayed selected and blocked the others. But then it would have stayed lit.
- **Cause:** any mouse movement over the map paused the lights for 10 seconds, and browsers can report movement for a mouse that lies still. Sending such signals on purpose gave the same fault. It was not recorded in the browser where it was first seen.
- **Fix:** only clicks, taps, scrolling and keys pause the lights. Pointing at a trail still shows that one first.
- **Result:** during 43 such signals, a new trail lit up every 5 seconds. Before, none did while the signals kept coming.
- **Found on the way:** only 6 of 14 trails were large enough on the map to get a turn. Now every trail in view does, because the caption explains the small ones.

## Redraw the map only on changes
*24 December 2026*

- **Problem:** the map drew everything again for every edit, about twice a second. About 9 in 10 edits are not at a place, so nothing on the map had changed.
- **Cause:** each edit produced new `trails` and `places` arrays. A signal compares arrays by reference, so equal contents still counted as a change and started a full repaint.
- **Fix:** both `computed` signals have an `equal` function that compares the contents. If nothing changed, they keep the old array and the map is not told.
- **Result:** processor use fell from 24% to 10%, with both versions running side by side. Replaying an hour of edits gave the right trails and dots in all 232 comparisons.

## Forget old edits
*24 December 2026*

- **Problem:** in a 30-minute run, processor use rose from 18% to 33%, and memory grew the whole time. Every edit was kept until the page was closed.
- **First guess, and it was wrong:** that the stored edits slowed the app down. A copy with three times as many edits used no more processor time (22% and 23%). In a second 30-minute run it followed how many edits arrived, not how long the page was open, which led to the redraw problem above. Other programs on the computer may have added to the first rise.
- **Fix:** the stored edits still took up memory, so edits older than 25 minutes are now dropped once a minute. Edits at places stay while their editor keeps editing places, so a trail is never shortened.
- **Result:** with an hour of edits loaded, 2,800 are kept instead of 6,480. Trails and dots were the same with and without forgetting in all 288 comparisons, including a trail 47 minutes long. Memory still grows by about 2 MB an hour.

## Look further back in quiet hours
*23 December 2026*

- **Problem:** at 03:00 UTC the last 20 minutes contained no trails, so a visitor would have seen an empty map.
- **Fix:** if fewer than 4 trails are lit after opening, the app loads the 20 minutes before, once, and keeps trails for longer. The map says "Quiet hour", so older trails are not passed off as current.
- **Result:** 10 trails instead of 0 for that hour, for about 12 extra requests. This was measured on one night's edits.

## Recover from a lost connection
*23 December 2026*

- **Problem:** Wikipedia closes the feed about every 15 minutes, and laptops lose their connection. Edits made in the meantime could be lost.
- **Fix:** the browser continues a short cut by itself. After a longer one, the app loads the recent edits again and joins the feed where they end, waiting longer after each failure. A tab hidden for a minute pauses, which saves about 4 MB a minute.
- **Result:** live again 2 to 3 seconds after cuts of 8 and 24 seconds, with 0 of 273 edits lost. The test really cut the connection, because the browser's offline mode does not interrupt an open feed.

## Join the live feed without a gap
*23 December 2026*

- **Problem:** recent edits and the live feed come from two places. If the feed connects late, the edits in between are missed.
- **Fix:** the feed starts 10 seconds before the loaded edits end, by Wikipedia's clock and not the visitor's. Edits that arrive twice are recognised by their revision number.
- **Result:** with the feed held back for 8 seconds, the old version missed 17 of 145 edits and the new one none. On a normal connection, neither missed any.

## Check places with Wikidata
*23 December 2026*

- **Problem:** companies and people appeared on the map, because their articles often contain the coordinates of an address.
- **Fix:** a place needs coordinates in its Wikidata entry too. Asking only for coordinates takes about 6 KB for 50 places. The usual query returns megabytes, and gave the same answer for all 167 places compared.
- **Result:** 25 of 232 dots were left out, mostly companies. The cost is a few real places, such as a barracks. If Wikidata does not answer, places are shown unchecked.

## Load the last 20 minutes on opening
*23 December 2026*

- **Problem:** a trail needs three places by one person. With live edits only, the first one typically took nearly 3 minutes to appear, and few visitors wait that long.
- **Fix:** the app loads the last 20 minutes first, with edits and coordinates in one query per language, and plays them in order over 10 seconds.
- **Result:** the first trail appears after about 4 seconds.

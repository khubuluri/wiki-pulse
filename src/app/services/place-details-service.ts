import { Injectable, inject } from '@angular/core';
import { Observable, catchError, concat, map, of, retry, shareReplay, switchMap } from 'rxjs';
import { LanguageCode } from '../models/language';
import { Place } from '../models/place';
import { PlaceDetails } from '../models/place-details';
import {
  DescriptionResponse,
  FileResponse,
  Summary,
  SummaryResponse,
  descriptionQuery,
  fileQuery,
  summaryQuery,
  toDescription,
  toPicture,
  toSummary,
} from './article-summary';
import { joinRequests } from './join-requests';
import { WikipediaClient } from './wikipedia-client';

/** One by one, a trail of 20 places could use up all requests of a minute. */
const LOAD_AHEAD = 5;
/** When only this many of the next places are loaded, it is time for more. */
const FEW_LEFT = 2;
/** Photos are by far the heaviest part. */
const PHOTOS_AHEAD = 2;

interface Article extends Summary {
  readonly language: LanguageCode;
}

/** Loads what the note shows about a place, when somebody opens it or is about to. */
@Injectable({ providedIn: 'root' })
export class PlaceDetailsService {
  private readonly wikipedia = inject(WikipediaClient);
  private readonly loaded = new Map<string, Observable<PlaceDetails>>();
  private readonly photos = new Set<string>();

  private readonly askArticle = joinRequests((language: LanguageCode, titles) =>
    this.wikipedia.get<SummaryResponse>(
      `${language}.wikipedia.org`,
      summaryQuery(titles, language),
      'visitor',
    ),
  );
  private readonly askFile = joinRequests((language: LanguageCode, files) =>
    this.wikipedia.get<FileResponse>(`${language}.wikipedia.org`, fileQuery(files), 'visitor'),
  );
  private readonly askDescription = joinRequests((host: 'www.wikidata.org', ids) =>
    this.wikipedia.get<DescriptionResponse>(host, descriptionQuery(ids), 'visitor'),
  );

  /** Gives the text first, and once more with the picture. A place is loaded only once. */
  load(place: Place): Observable<PlaceDetails> {
    const known = this.loaded.get(place.id);
    if (known) return known;

    // After a failure, the next one who asks starts it again.
    const details$ = this.loadDetails(place).pipe(shareReplay(1));
    this.loaded.set(place.id, details$);
    return details$;
  }

  /** Prepares the places that come next, the nearest first. */
  loadAhead(places: readonly Place[]): void {
    const ready = places.findIndex(({ id }) => !this.loaded.has(id));
    if (ready >= 0 && ready <= FEW_LEFT) {
      for (const place of places.slice(ready, ready + LOAD_AHEAD)) this.prepare(place);
    }
    for (const place of places.slice(0, PHOTOS_AHEAD)) {
      if (this.photos.has(place.id)) continue;
      this.photos.add(place.id);
      this.prepare(place, ({ picture }) => {
        // The browser keeps it until the note shows it.
        if (picture) new Image().src = picture.url;
      });
    }
  }

  private prepare(place: Place, next?: (details: PlaceDetails) => void): void {
    // A failure only matters once somebody opens the place, and then it is tried again.
    this.load(place).subscribe({ next, error: () => undefined });
  }

  private loadDetails({ id, language, title }: Place): Observable<PlaceDetails> {
    return this.loadArticle(language, title).pipe(
      switchMap((edited) => {
        if (language === 'en') return this.describe(edited, edited, edited.description);
        if (!edited.englishTitle) return this.describeWithoutEnglish(id, edited);
        return this.loadArticle('en', edited.englishTitle).pipe(
          switchMap((english) =>
            this.describe(english.text ? english : edited, edited, english.description),
          ),
        );
      }),
    );
  }

  private describeWithoutEnglish(id: string, edited: Article): Observable<PlaceDetails> {
    return this.askDescription('www.wikidata.org', id).pipe(
      map((response) => toDescription(response, id)),
      // The article itself is already here, and more important.
      catchError(() => of(null)),
      switchMap((description) => this.describe(edited, edited, description)),
    );
  }

  /** The text comes from the shown article, and the picture from the edited one if need be. */
  private describe(
    shown: Article,
    edited: Article,
    description: string | null,
  ): Observable<PlaceDetails> {
    const { title, text, language } = shown;
    const url = `https://${language}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;
    const details = { title, description, text, language, url };
    const source = [shown, edited].find(({ picture }) => picture);
    const file = source?.file;
    if (!file) return of({ ...details, picture: null });

    const picture$ = this.askFile(source.language, file).pipe(
      map((response) => toPicture(response, file, source.picture)),
      catchError(() => of(null)),
    );
    return concat(
      of({ ...details, picture: undefined }),
      picture$.pipe(map((picture) => ({ ...details, picture }))),
    );
  }

  private loadArticle(language: LanguageCode, title: string): Observable<Article> {
    return this.askArticle(language, title).pipe(
      retry(1),
      map((response) => {
        const summary = toSummary(response, title, language);
        if (!summary) throw new Error('The article does not exist any more');
        return { ...summary, language };
      }),
    );
  }
}

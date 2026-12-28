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
import { WikipediaClient } from './wikipedia-client';

interface Article extends Summary {
  readonly language: LanguageCode;
}

/** Loads what the card shows about a place, only when somebody asks for it. */
@Injectable({ providedIn: 'root' })
export class PlaceDetailsService {
  private readonly wikipedia = inject(WikipediaClient);
  private readonly loaded = new Map<string, Observable<PlaceDetails>>();

  /** Gives the text first, and once more with the picture. A place is loaded only once. */
  load(place: Place): Observable<PlaceDetails> {
    const known = this.loaded.get(place.id);
    if (known) return known;

    // After a failure, the next one who asks starts it again.
    const details$ = this.loadDetails(place).pipe(shareReplay(1));
    this.loaded.set(place.id, details$);
    return details$;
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
    return this.wikipedia
      .get<DescriptionResponse>('www.wikidata.org', descriptionQuery(id), 'visitor')
      .pipe(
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
    if (!source?.file) return of({ ...details, picture: null });

    const picture$ = this.wikipedia
      .get<FileResponse>(`${source.language}.wikipedia.org`, fileQuery(source.file), 'visitor')
      .pipe(
        map((response) => toPicture(response, source.picture)),
        catchError(() => of(null)),
      );
    return concat(
      of({ ...details, picture: undefined }),
      picture$.pipe(map((picture) => ({ ...details, picture }))),
    );
  }

  private loadArticle(language: LanguageCode, title: string): Observable<Article> {
    return this.wikipedia
      .get<SummaryResponse>(`${language}.wikipedia.org`, summaryQuery(title, language), 'visitor')
      .pipe(
        retry(1),
        map((response) => {
          const summary = toSummary(response, language);
          if (!summary) throw new Error('The article does not exist any more');
          return { ...summary, language };
        }),
      );
  }
}

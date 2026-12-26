import { Theme } from '../models/theme';
import { countryName } from './country-names';

const MINUTE_MS = 60_000;

/** A trail in words. */
export interface TrailText {
  /** For a list under a heading: "Railway stations in Japan". */
  readonly subject: string;
  /** Such as "6 places in 10 minutes". */
  readonly detail: string;
  /** For a trail that stands alone. */
  readonly sentence: string;
}

export function describeTrail(theme: Theme, placeCount: number, durationMs: number): TrailText {
  const subject = toSubject(theme);
  const duration = toDuration(durationMs);
  // Without a theme, "working through" would sound more planned than it is.
  const action = theme.kind ? 'working through' : 'editing articles about';
  return {
    subject: subject[0].toUpperCase() + subject.slice(1),
    detail: `${placeCount} places in ${duration}`,
    sentence: `Someone is ${action} ${subject}. ${placeCount} articles in ${duration}.`,
  };
}

function toSubject({ kind, isKindWhole, countries, isCountryWhole, countryCount }: Theme): string {
  const what = kind ? (isKindWhole ? kind.many : withOthers(kind.many)) : 'places';

  if (countries.length > 0) {
    return `${what}${isCountryWhole ? '' : ', mostly'} in ${countries.map(countryName).join(' and ')}`;
  }
  if (countryCount > 1) return `${what} across ${countryCount} countries`;
  // Too little is known about where they are.
  return kind ? what : 'various places';
}

/** Churches and other places, but: towns, villages and other places. */
function withOthers(many: string): string {
  return `${many.replace(' and ', ', ')} and other places`;
}

function toDuration(ms: number): string {
  const minutes = Math.round(ms / MINUTE_MS);
  const hours = Math.floor(minutes / 60);
  if (minutes < 1) return 'under a minute';
  if (minutes === 1) return 'a minute';
  if (hours < 1) return `${minutes} minutes`;
  return hours === 1 ? 'over an hour' : `over ${hours} hours`;
}

import { Place } from '../../models/place';

const MINUTE_MS = 60_000;

/** Such as 41°51′ N, 44°43′ E, as in the index of an atlas. */
export function toCoordinates({ latitude, longitude }: Place): string {
  return `${toDegrees(latitude, 'N', 'S')}, ${toDegrees(longitude, 'E', 'W')}`;
}

function toDegrees(value: number, plus: string, minus: string): string {
  const minutes = Math.round(Math.abs(value) * 60);
  const rest = String(minutes % 60).padStart(2, '0');
  return `${Math.floor(minutes / 60)}°${rest}′ ${value < 0 ? minus : plus}`;
}

export function toTimeAgo(time: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - time.getTime()) / MINUTE_MS);
  if (minutes < 1) return 'just now';
  if (minutes === 1) return 'a minute ago';
  return minutes < 60 ? `${minutes} minutes ago` : 'over an hour ago';
}

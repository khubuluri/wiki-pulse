import { Injectable, signal } from '@angular/core';

/** Named after the app, because every site on the same address shares the storage. */
const KEY = 'wiki-pulse.motion';

/** Whether the app may move things by itself. Every animation has to ask here first. */
@Injectable({ providedIn: 'root' })
export class MotionService {
  private readonly isOn = signal(load() !== 'off');
  readonly on = this.isOn.asReadonly();

  /** Remembers the choice for the next visit. */
  toggle(): void {
    this.isOn.update((isOn) => !isOn);
    save(this.isOn() ? 'on' : 'off');
  }
}

// Browsers can block storage. The switch still works then, but forgets the choice.
function load(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function save(choice: 'on' | 'off'): void {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    return;
  }
}

import { Component, input, linkedSignal, signal } from '@angular/core';
import { DescribedTrail } from '../../models/described-trail';

/** What people are working on right now, one line per trail. */
@Component({
  selector: 'app-trail-list',
  styleUrl: './trail-list.scss',
  templateUrl: './trail-list.html',
  host: {
    '(pointerenter)': 'isBeingRead.set(true)',
    '(pointerleave)': 'isBeingRead.set(false)',
  },
})
export class TrailList {
  readonly trails = input.required<readonly DescribedTrail[]>();

  protected readonly isBeingRead = signal(false);

  /** Lines keep their places while somebody reads them. New ones join at the end until then. */
  protected readonly shown = linkedSignal<
    { trails: readonly DescribedTrail[]; isBeingRead: boolean },
    readonly DescribedTrail[]
  >({
    source: () => ({ trails: this.trails(), isBeingRead: this.isBeingRead() }),
    computation: ({ trails, isBeingRead }, previous) =>
      isBeingRead && previous ? inOrderOf(previous.value, trails) : trails,
  });
}

function inOrderOf(
  before: readonly DescribedTrail[],
  trails: readonly DescribedTrail[],
): readonly DescribedTrail[] {
  const byEditor = new Map(trails.map((trail) => [trail.editor, trail]));
  const known = new Set(before.map(({ editor }) => editor));
  return [
    ...before.flatMap(({ editor }) => byEditor.get(editor) ?? []),
    ...trails.filter(({ editor }) => !known.has(editor)),
  ];
}

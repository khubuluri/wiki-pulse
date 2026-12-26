import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DescribedTrail } from '../../models/described-trail';
import { TrailList } from './trail-list';

const trail = (editor: string, subject = editor): DescribedTrail => ({
  editor,
  color: '#ff0000',
  text: { subject, detail: '3 places in 5 minutes', sentence: '' },
  rank: 0,
  startedAt: new Date(0),
});

describe('TrailList', () => {
  let fixture: ComponentFixture<TrailList>;
  let list: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(TrailList);
    list = fixture.nativeElement as HTMLElement;
  });

  const show = (...trails: DescribedTrail[]) => {
    fixture.componentRef.setInput('trails', trails);
    fixture.detectChanges();
  };
  const point = (type: 'pointerenter' | 'pointerleave') => {
    list.dispatchEvent(new Event(type));
    fixture.detectChanges();
  };
  const subjects = () => [...list.querySelectorAll('.subject')].map((line) => line.textContent);

  it('shows each trail in its colour', () => {
    show(trail('a', 'Railway stations in Japan'));
    const line = list.querySelector('li')!;
    expect(line.style.getPropertyValue('--color')).toBe('#ff0000');
    expect(subjects()).toEqual(['Railway stations in Japan']);
    expect(line.querySelector('.detail')?.textContent).toBe('3 places in 5 minutes');
  });

  it('says so while there are no trails yet', () => {
    show();
    expect(list.textContent).toContain('Looking for the first trails…');
    show(trail('a'));
    expect(list.textContent).not.toContain('Looking for');
  });

  it('follows the order it is given', () => {
    show(trail('a'), trail('b'));
    show(trail('c'), trail('b'), trail('a'));
    expect(subjects()).toEqual(['c', 'b', 'a']);
  });

  it('keeps lines in place while somebody points at the list', () => {
    show(trail('a'), trail('b'), trail('c'));
    point('pointerenter');

    show(trail('new'), trail('c', 'c, now longer'), trail('a'));
    expect(subjects()).toEqual(['a', 'c, now longer', 'new']);
    show(trail('newer'), trail('new'), trail('c'), trail('a'));
    expect(subjects()).toEqual(['a', 'c', 'new', 'newer']);

    point('pointerleave');
    expect(subjects()).toEqual(['newer', 'new', 'c', 'a']);
  });
});

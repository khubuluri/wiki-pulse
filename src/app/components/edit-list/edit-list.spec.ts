import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WikiEdit } from '../../models/wiki-edit';
import { EditList } from './edit-list';

describe('EditList', () => {
  let fixture: ComponentFixture<EditList>;
  let page: HTMLElement;

  const show = async (edits: WikiEdit[]) => {
    fixture.componentRef.setInput('edits', edits);
    await fixture.whenStable();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(EditList);
    page = fixture.nativeElement as HTMLElement;
  });

  it('says it is waiting until the first edit arrives', async () => {
    await show([]);
    expect(page.textContent).toContain('Waiting for edits');
  });

  it('shows each edit with its time and a link to the article, in the given order', async () => {
    const time = new Date(2026, 11, 22, 9, 5, 7);
    await show([
      { id: '2', title: 'Batumi', url: 'https://en.wikipedia.org/wiki/Batumi', time },
      { id: '1', title: 'Tbilisi', url: 'https://en.wikipedia.org/wiki/Tbilisi', time },
    ]);

    const links = [...page.querySelectorAll('a')];
    expect(links.map(({ textContent }) => textContent)).toEqual(['Batumi', 'Tbilisi']);
    expect(links[0].href).toBe('https://en.wikipedia.org/wiki/Batumi');
    expect(page.querySelector('time')?.textContent).toBe('09:05:07');
    expect(page.textContent).not.toContain('Waiting for edits');
  });
});

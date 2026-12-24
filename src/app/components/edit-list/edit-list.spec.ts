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

  it('shows each edit with its time, language and a link to the article, in the given order', async () => {
    const time = new Date(2026, 11, 22, 9, 5, 7);
    await show([
      {
        id: '2',
        editor: 'editor-1',
        language: 'ka',
        title: 'ბათუმი',
        url: 'https://ka.wikipedia.org/wiki/ბათუმი',
        time,
      },
      {
        id: '1',
        editor: 'editor-1',
        language: 'en',
        title: 'Tbilisi',
        url: 'https://en.wikipedia.org/wiki/Tbilisi',
        time,
      },
    ]);

    const links = [...page.querySelectorAll('a')];
    expect(links.map(({ textContent }) => textContent)).toEqual(['ბათუმი', 'Tbilisi']);
    expect(links[1].href).toBe('https://en.wikipedia.org/wiki/Tbilisi');
    expect(links[0].lang).toBe('ka');
    const languages = [...page.querySelectorAll('.language')];
    expect(languages.map(({ textContent }) => textContent)).toEqual(['Georgian', 'English']);
    expect(page.querySelector('time')?.textContent).toBe('09:05:07');
    expect(page.textContent).not.toContain('Waiting for edits');
  });
});

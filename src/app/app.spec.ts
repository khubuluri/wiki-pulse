import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { FakeEventSource, fakeRecentEdits } from '../testing';
import { App } from './app';

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource);
    // The map needs WebGL, which the test environment does not have.
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [fakeRecentEdits().provider],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows the connection, the count and the latest edits', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('[role=status]')?.textContent).toBe('disconnected');

    FakeEventSource.last.onopen?.();
    FakeEventSource.last.sendEdit('Tbilisi');
    await fixture.whenStable();

    expect(page.querySelector('[role=status]')?.textContent).toBe('connected');
    expect(page.querySelector('header')?.textContent).toContain('Edits received: 1');
    const link = page.querySelector<HTMLAnchorElement>('app-edit-list a');
    expect(link?.textContent).toBe('Tbilisi');
    expect(page.querySelector('app-edit-list')?.textContent).toContain('English');
  });
});

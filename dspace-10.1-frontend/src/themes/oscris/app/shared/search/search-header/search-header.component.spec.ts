import { OscrisSearchHeaderComponent } from './search-header.component';

describe('OscrisSearchHeaderComponent', () => {
  let component: OscrisSearchHeaderComponent;

  beforeEach(() => {
    component = new OscrisSearchHeaderComponent();
  });

  it('shows a subtitle for the entities that have one', () => {
    for (const configuration of ['publication', 'person', 'project', 'orgunit']) {
      component.configuration = configuration;
      expect(component.subtitleKey).toBe(`oscris.search.${configuration}.subtitle`);
    }
  });

  it('has no subtitle for the other configurations', () => {
    component.configuration = 'default';
    expect(component.subtitleKey).toBeNull();
    component.configuration = undefined;
    expect(component.subtitleKey).toBeNull();
  });

  it('names both countries in the title of the shared documents search', () => {
    component.configuration = 'publication';
    component.shared = { community: 'c', rest: '', withName: 'Haití', scopeName: 'Cuba' };
    expect(component.sharedTitleKey).toBe('oscris.search.shared.title');
    expect(component.subtitleKey).toBe('oscris.search.shared.subtitle');

    component.shared = { community: 'c', rest: '', withName: 'Haití', scopeName: null };
    expect(component.sharedTitleKey).toBe('oscris.search.shared.title-with');
  });

  it('keeps the normal title when it is not a shared documents search', () => {
    component.configuration = 'publication';
    component.shared = null;
    expect(component.sharedTitleKey).toBeNull();
    expect(component.subtitleKey).toBe('oscris.search.publication.subtitle');

    component.configuration = 'person';
    component.shared = { community: 'c', rest: '', withName: 'Haití', scopeName: null };
    expect(component.sharedTitleKey).toBeNull();
  });

  it('offers the citation export (RIS, BibTeX) only in the documents search', () => {
    component.configuration = 'publication';
    expect(component.showCitations).toBeTrue();
    component.configuration = 'person';
    expect(component.showCitations).toBeFalse();
  });

  it('does not offer the citation export when the title is hidden', () => {
    component.configuration = 'publication';
    component.showTitle = false;
    expect(component.showCitations).toBeFalse();
  });
});

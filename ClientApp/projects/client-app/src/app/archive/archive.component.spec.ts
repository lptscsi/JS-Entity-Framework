import { HttpClient } from '@angular/common/http';
import { DbSet } from 'jriapp-lib';
import { ArchiveComponent } from './archive.component';

describe('Archive store navigation', () => {
  it('reuses parent rows and search when returning from a cyclic relationship', () => {
    const page = new ArchiveComponent(jasmine.createSpyObj<HttpClient>('http', ['get', 'post']));
    const folder = { set: 'Entity1', typeId: 1, label: 'Folder', icon: 'folder' };
    const documents = { set: 'Entity2', typeId: 2, label: 'Document', icon: 'file' };
    const rows = [{ Id: 1, Name: 'Policies' }, { Id: 2, Name: 'Operations' }];
    const set = (items: object[]) => ({
      items, getFieldInfos: () => [{ fieldName: 'Name', dataType: 'String', fieldType: 'None' }]
    }) as unknown as DbSet;
    page['sets'].set(folder.set, set(rows));
    page['sets'].set(documents.set, set([{ Id: 3, Name: 'Retention' }, { Id: 4, Name: 'Other' }]));
    const reload = spyOn(page, 'reload');
    page.select(folder);
    page.search = 'pol';
    page.filter();
    page.drill(page.rows[0], { section: documents, label: 'contains', ids: new Set([3]) });
    expect(page.rows.map(r => r['Id'])).toEqual([3]);
    page.drill(page.rows[0], { section: folder, label: 'folders', ids: new Set([2]) });
    expect(page.rows[0]).toBe(rows[1] as any);
    page.goUp(1);
    expect(page.rows.map(r => r['Id'])).toEqual([3]);
    page.goUp(0);
    expect(page.search).toBe('pol');
    expect(page.rows.length).toBe(1);
    expect(page.rows[0]).toBe(rows[0] as any);
    expect(reload).not.toHaveBeenCalled();
    page.ngOnDestroy();
  });
});

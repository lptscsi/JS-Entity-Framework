import { buildFolderTree, mapFolderItemsToNodes, toFolderNodeData } from './folder.service';
import * as FOLDER_DB from '../db/folderDB';

function makeItem(name: string, opts: any = {}): FOLDER_DB.FileSystemObject {
  const item: any = {
    Key: opts.key ?? name.toLowerCase(),
    ParentKey: opts.parentKey ?? null,
    Name: name,
    Level: opts.level ?? 0,
    HasSubDirs: opts.hasSubDirs ?? false,
    IsFolder: opts.isFolder ?? true,
    fullPath: opts.fullPath ?? name
  };
  return item as FOLDER_DB.FileSystemObject;
}

describe('FolderService tree mapping', () => {
  it('maps an item to FolderNodeData', () => {
    const item = makeItem('src', {
      key: 'k-src',
      parentKey: 'k-app',
      level: 1,
      hasSubDirs: true,
      isFolder: true,
      fullPath: 'Application\\src'
    });

    const data = toFolderNodeData(item);

    expect(data.name).toBe('src');
    expect(data.fullPath).toBe('Application\\src');
    expect(data.level).toBe(1);
    expect(data.isFolder).toBeTrue();
    expect(data.hasSubDirs).toBeTrue();
    expect(data.parentKey).toBe('k-app');
    expect(data.item).toBe(item);
  });

  it('falls back to the item name when fullPath is not available', () => {
    const item = makeItem('Root', { fullPath: null });
    expect(toFolderNodeData(item).fullPath).toBe('Root');
  });

  it('maps root and child items to leaf-aware tree nodes', () => {
    const branch = makeItem('Application', { key: 'a', hasSubDirs: true });
    const emptyFolder = makeItem('Empty', { key: 'e', hasSubDirs: false });
    const file = makeItem('readme.txt', { key: 'f', isFolder: false, hasSubDirs: false });

    const nodes = mapFolderItemsToNodes([branch, emptyFolder, file]);

    expect(nodes.length).toBe(3);
    expect(nodes[0].key).toBe('a');
    expect(nodes[0].label).toBe('Application');
    expect(nodes[0].leaf).toBeFalse();
    expect(nodes[0].collapsedIcon).toBe('pi pi-folder');
    expect(nodes[0].expandedIcon).toBe('pi pi-folder-open');
    expect(nodes[0].expanded).toBeFalse();

    expect(nodes[1].leaf).toBeTrue();
    expect(nodes[1].icon).toBeUndefined();

    expect(nodes[2].leaf).toBeTrue();
    expect(nodes[2].icon).toBe('pi pi-file');
    expect(nodes[2].data?.isFolder).toBeFalse();
  });

  it('builds a nested tree from ReadAll items via ParentKey', () => {
    const items = [
      makeItem('Application', { key: 'a', hasSubDirs: true, level: 0, fullPath: 'Application' }),
      makeItem('src', { key: 'c', parentKey: 'a', hasSubDirs: true, level: 1, fullPath: 'Application\\src' }),
      makeItem('app', { key: 'g', parentKey: 'c', hasSubDirs: false, level: 2, fullPath: 'Application\\src\\app' }),
      makeItem('docs', { key: 'd', parentKey: 'a', hasSubDirs: false, level: 1, fullPath: 'Application\\docs' }),
      makeItem('bin', { key: 'b', hasSubDirs: true, level: 0, fullPath: 'bin' }),
      makeItem('readme.txt', { key: 'f', parentKey: 'b', isFolder: false, hasSubDirs: false, level: 1, fullPath: 'bin\\readme.txt' })
    ];

    const roots = buildFolderTree(items);

    expect(roots.map(r => r.label)).toEqual(['Application', 'bin']);
    const app = roots[0];
    expect(app.children?.map(c => c.label)).toEqual(['src', 'docs']);
    expect(app.expanded).toBeTrue();
    expect(app.children![0].children?.map(c => c.label)).toEqual(['app']);
    expect(app.children![0].expanded).toBeTrue();
    expect(app.children![1].expanded).toBeFalsy();
    expect(app.children![0].children![0].expanded).toBeFalsy();

    const bin = roots[1];
    expect(bin.children?.map(c => c.label)).toEqual(['readme.txt']);
    expect(bin.children![0].leaf).toBeTrue();
    expect(bin.children![0].icon).toBe('pi pi-file');
  });

  it('can build the nested tree collapsed and treats missing parents as roots', () => {
    const items = [
      makeItem('Application', { key: 'a', hasSubDirs: true }),
      makeItem('src', { key: 'c', parentKey: 'a', hasSubDirs: false }),
      makeItem('Orphan', { key: 'o', parentKey: 'missing', hasSubDirs: false })
    ];

    const roots = buildFolderTree(items, false);

    expect(roots.map(r => r.label)).toEqual(['Application', 'Orphan']);
    expect(roots[0].children?.length).toBe(1);
    expect(roots[0].expanded).toBeFalsy();
  });
});

import { ChangeDetectorRef } from '@angular/core';
import { TreeNode } from 'primeng/api';
import { TreeSampleComponent, filterTreeNodes } from './tree-sample.component';
import { FolderNodeData, FolderService } from '../../services/folder.service';

function makeItem(name: string, opts: any = {}): any {
  return {
    Key: opts.key ?? name.toLowerCase(),
    ParentKey: opts.parentKey ?? null,
    Name: name,
    Level: opts.level ?? 0,
    HasSubDirs: opts.hasSubDirs ?? false,
    IsFolder: opts.isFolder ?? true,
    fullPath: opts.fullPath ?? name
  };
}

function makeNode(item: any, children?: TreeNode<FolderNodeData>[], expanded = false): TreeNode<FolderNodeData> {
  const isFolder = !!item.IsFolder;
  const hasSubDirs = !!item.HasSubDirs;
  const node: TreeNode<FolderNodeData> = {
    key: item.Key,
    label: item.Name,
    data: {
      item,
      name: item.Name,
      fullPath: item.fullPath ?? item.Name,
      level: item.Level,
      isFolder,
      hasSubDirs,
      parentKey: item.ParentKey ?? null
    },
    leaf: !(isFolder && hasSubDirs),
    expanded
  };
  if (children) {
    node.children = children;
  }
  return node;
}

interface ServiceStub {
  initPromise: Promise<void>;
  loadRoot: jasmine.Spy;
  loadChildren: jasmine.Spy;
  loadAll: jasmine.Spy;
}

function createComponent(overrides: Partial<ServiceStub> = {}) {
  const stub: ServiceStub = {
    initPromise: Promise.resolve(),
    loadRoot: jasmine.createSpy('loadRoot').and.returnValue(Promise.resolve([])),
    loadChildren: jasmine.createSpy('loadChildren').and.returnValue(Promise.resolve([])),
    loadAll: jasmine.createSpy('loadAll').and.returnValue(Promise.resolve([])),
    ...overrides
  };
  const cdr = {
    markForCheck: () => undefined,
    detectChanges: () => undefined
  } as unknown as ChangeDetectorRef;
  const component = new TreeSampleComponent(stub as unknown as FolderService, cdr);
  return { component, stub };
}

function makeEvent(): Event {
  return {
    preventDefault: jasmine.createSpy('preventDefault'),
    stopPropagation: jasmine.createSpy('stopPropagation')
  } as unknown as Event;
}

describe('TreeSampleComponent', () => {
  it('loads the root on init and exposes root/loaded counts', async () => {
    const rootA = makeNode(makeItem('Application', { key: 'a', hasSubDirs: true, fullPath: 'Application' }));
    const rootB = makeNode(makeItem('bin', { key: 'b', hasSubDirs: false, fullPath: 'bin' }));
    const { component, stub } = createComponent({
      loadRoot: jasmine.createSpy('loadRoot').and.returnValue(Promise.resolve([rootA, rootB]))
    });

    await component.ngOnInit();

    expect(stub.loadRoot).toHaveBeenCalledWith(false);
    expect(component.initialized).toBeTrue();
    expect(component.isLoading).toBeFalse();
    expect(component.rootCount).toBe(2);
    expect(component.loadedCount).toBe(2);
    expect(component.visibleNodes.map(n => n.label)).toEqual(['Application', 'bin']);
    expect(component.selectedData).toBeNull();
    component.ngOnDestroy();
  });

  it('lazy-loads children on expand and keeps them cached on collapse', async () => {
    const rootItem = makeItem('Application', { key: 'a', hasSubDirs: true, fullPath: 'Application' });
    const rootNode = makeNode(rootItem);
    const childItem = makeItem('src', {
      key: 'c', parentKey: 'a', level: 1, hasSubDirs: false, fullPath: 'Application\\src'
    });
    const childNode = makeNode(childItem);
    const { component, stub } = createComponent({
      loadRoot: jasmine.createSpy('loadRoot').and.returnValue(Promise.resolve([rootNode])),
      loadChildren: jasmine.createSpy('loadChildren').and.returnValue(Promise.resolve([childNode]))
    });
    await component.ngOnInit();

    await component.onNodeExpand({ node: rootNode });

    expect(stub.loadChildren).toHaveBeenCalledWith(rootItem, false);
    expect(rootNode.children).toEqual([childNode]);
    expect(rootNode.expanded).toBeTrue();
    expect(rootNode.loading).toBeFalse();
    expect(component.loadedCount).toBe(2);

    component.onNodeCollapse({ node: rootNode });
    expect(rootNode.expanded).toBeFalse();
    expect(rootNode.children).toEqual([childNode]);
    expect(stub.loadChildren).toHaveBeenCalledTimes(1);

    await component.onNodeExpand({ node: rootNode });
    expect(stub.loadChildren).toHaveBeenCalledTimes(1);
    expect(rootNode.expanded).toBeTrue();
    component.ngOnDestroy();
  });

  it('keeps a node retryable when loading children fails', async () => {
    const rootItem = makeItem('Application', { key: 'a', hasSubDirs: true, fullPath: 'Application' });
    const rootNode = makeNode(rootItem);
    const childNode = makeNode(makeItem('src', { key: 'c', parentKey: 'a', level: 1, fullPath: 'Application\\src' }));
    const loadChildren = jasmine.createSpy('loadChildren')
      .and.returnValue(Promise.reject(new Error('network down')));
    const { component } = createComponent({
      loadRoot: jasmine.createSpy('loadRoot').and.returnValue(Promise.resolve([rootNode])),
      loadChildren
    });
    await component.ngOnInit();

    await component.onNodeExpand({ node: rootNode });
    expect(rootNode.expanded).toBeFalse();
    expect(rootNode.loading).toBeFalse();
    expect(rootNode.children).toBeUndefined();

    loadChildren.and.returnValue(Promise.resolve([childNode]));
    await component.onNodeExpand({ node: rootNode });
    expect(rootNode.expanded).toBeTrue();
    expect(rootNode.children).toEqual([childNode]);
    component.ngOnDestroy();
  });

  it('toggles folders on double-click and ignores files', async () => {
    const folderItem = makeItem('Application', { key: 'a', hasSubDirs: true });
    const child = makeNode(makeItem('src', { key: 'c', parentKey: 'a', level: 1 }));
    const folderNode = makeNode(folderItem, [child], true);
    const fileNode = makeNode(makeItem('readme.txt', { key: 'f', isFolder: false, hasSubDirs: false }));
    const { component, stub } = createComponent({
      loadRoot: jasmine.createSpy('loadRoot').and.returnValue(Promise.resolve([folderNode, fileNode]))
    });
    await component.ngOnInit();

    component.onNodeDblClick(folderNode, makeEvent());
    expect(folderNode.expanded).toBeFalse();
    expect(folderNode.children).toEqual([child]);

    component.onNodeDblClick(folderNode, makeEvent());
    expect(folderNode.expanded).toBeTrue();
    expect(stub.loadChildren).not.toHaveBeenCalled();

    component.onNodeDblClick(fileNode, makeEvent());
    expect(fileNode.expanded).toBeFalsy();
    component.ngOnDestroy();
  });

  it('populates details when a node is selected', async () => {
    const appItem = makeItem('Application', {
      key: 'a', hasSubDirs: true, fullPath: 'Application\\src'
    });
    const child = makeNode(makeItem('src', { key: 'c', parentKey: 'a', level: 1 }));
    const appNode = makeNode(appItem, [child], true);
    const { component } = createComponent({
      loadRoot: jasmine.createSpy('loadRoot').and.returnValue(Promise.resolve([appNode]))
    });
    await component.ngOnInit();

    component.onSelectionChange(appNode);

    expect(component.selectedData?.name).toBe('Application');
    expect(component.selectedData?.isFolder).toBeTrue();
    expect(component.selectedData?.hasSubDirs).toBeTrue();
    expect(component.breadcrumbParts).toEqual(['Application', 'src']);
    expect(component.selectedChildCount).toBe(1);

    component.onSelectionChange(null);
    expect(component.selectedData).toBeNull();
    component.ngOnDestroy();
  });

  it('filters loaded nodes by label, expands ancestors, and clears selection when filtered out', async () => {
    const appItem = makeItem('Application', { key: 'a', hasSubDirs: true, fullPath: 'Application' });
    const srcItem = makeItem('src', { key: 's', parentKey: 'a', level: 1, hasSubDirs: true, fullPath: 'Application\\src' });
    const appSubItem = makeItem('app', { key: 'g', parentKey: 's', level: 2, hasSubDirs: false, fullPath: 'Application\\src\\app' });
    const docsItem = makeItem('docs', { key: 'd', parentKey: 'a', level: 1, hasSubDirs: false, fullPath: 'Application\\docs' });
    const docsNode = makeNode(docsItem);
    const appSubNode = makeNode(appSubItem);
    const srcNode = makeNode(srcItem, [appSubNode]);
    const appNode = makeNode(appItem, [srcNode, docsNode]);
    const binNode = makeNode(makeItem('bin', { key: 'b', hasSubDirs: false, fullPath: 'bin' }));
    const { component } = createComponent({
      loadRoot: jasmine.createSpy('loadRoot').and.returnValue(Promise.resolve([appNode, binNode]))
    });
    await component.ngOnInit();

    component.onSelectionChange(docsNode);
    expect(component.selectedData?.name).toBe('docs');

    component.onFilterChange('src');

    expect(component.visibleNodes.map(n => n.label)).toEqual(['Application']);
    expect(component.visibleNodes[0].expanded).toBeTrue();
    expect(component.visibleNodes[0].children?.map(n => n.label)).toEqual(['src']);
    expect(component.visibleNodes[0].children![0].children?.map(n => n.label)).toEqual(['app']);
    expect(component.selectedNode).toBeNull();

    component.onFilterChange('docs');
    expect(component.visibleNodes[0].children?.map(n => n.label)).toEqual(['docs']);
    component.onSelectionChange(component.visibleNodes[0].children![0]);
    expect(component.selectedNode?.key).toBe('d');

    component.onFilterChange('docs');
    expect(component.selectedNode?.key).toBe('d');

    component.onFilterChange('zzz');
    expect(component.visibleNodes.length).toBe(0);
    expect(component.selectedNode).toBeNull();

    component.clearFilter();
    expect(component.filterTerm).toBe('');
    expect(component.visibleNodes.map(n => n.label)).toEqual(['Application', 'bin']);
    expect(component.rootCount).toBe(2);
    expect(component.loadedCount).toBe(5);
    component.ngOnDestroy();
  });

  it('filters tree nodes with a pure helper without mutating the original tree', () => {
    const child = makeNode(makeItem('src', { key: 's', parentKey: 'a', level: 1 }));
    const root = makeNode(makeItem('Application', { key: 'a', hasSubDirs: true }), [child]);

    const filtered = filterTreeNodes([root], 'src');

    expect(filtered.map(n => n.label)).toEqual(['Application']);
    expect(filtered[0]).not.toBe(root);
    expect(filtered[0].expanded).toBeTrue();
    expect(filtered[0].children?.map(n => n.label)).toEqual(['src']);
    expect(root.expanded).toBeFalsy();
    expect(filterTreeNodes([root], '  ')).toEqual([root]);
  });

  it('toggles includeFiles by reloading root and reverts the switch on failure', async () => {
    const folderNode = makeNode(makeItem('Application', { key: 'a', hasSubDirs: true, fullPath: 'Application' }));
    const fileNode = makeNode(makeItem('readme.txt', {
      key: 'f', isFolder: false, hasSubDirs: false, fullPath: 'readme.txt'
    }));
    let fail = false;
    const calls: boolean[] = [];
    const loadRoot = jasmine.createSpy('loadRoot').and.callFake((includeFiles: boolean) => {
      calls.push(includeFiles);
      if (fail) {
        return Promise.reject(new Error('network down'));
      }
      return Promise.resolve(includeFiles ? [folderNode, fileNode] : [folderNode]);
    });
    const { component } = createComponent({ loadRoot });
    await component.ngOnInit();

    await component.onIncludeFilesChange(true);
    expect(calls).toEqual([false, true]);
    expect(component.includeFiles).toBeTrue();
    expect(component.visibleNodes.map(n => n.label)).toEqual(['Application', 'readme.txt']);
    expect(component.visibleNodes[1].data?.isFolder).toBeFalse();

    fail = true;
    await component.onIncludeFilesChange(false);
    expect(component.includeFiles).toBeTrue();
    expect(component.visibleNodes.map(n => n.label)).toEqual(['Application', 'readme.txt']);
    component.ngOnDestroy();
  });

  it('expands all via loadAll and collapses all without losing cached children', async () => {
    const rootItem = makeItem('Application', { key: 'a', hasSubDirs: true, fullPath: 'Application' });
    const childItem = makeItem('src', { key: 'c', parentKey: 'a', level: 1, hasSubDirs: true, fullPath: 'Application\\src' });
    const grandChild = makeNode(makeItem('app', { key: 'g', parentKey: 'c', level: 2 }));
    const childNode = makeNode(childItem, [grandChild], true);
    const rootNode = makeNode(rootItem, [childNode], true);
    const loadAll = jasmine.createSpy('loadAll').and.returnValue(Promise.resolve([rootNode]));
    const { component, stub } = createComponent({
      loadRoot: jasmine.createSpy('loadRoot').and.returnValue(Promise.resolve([])),
      loadAll
    });
    await component.ngOnInit();

    await component.onExpandAll();

    expect(loadAll).toHaveBeenCalledWith(false);
    expect(component.nodes).toEqual([rootNode]);
    expect(component.rootCount).toBe(1);
    expect(component.loadedCount).toBe(3);
    expect(rootNode.expanded).toBeTrue();
    expect(childNode.expanded).toBeTrue();
    expect(component.selectedNode).toBeNull();

    component.onCollapseAll();

    expect(rootNode.expanded).toBeFalse();
    expect(childNode.expanded).toBeFalse();
    expect(rootNode.children).toEqual([childNode]);
    expect(childNode.children).toEqual([grandChild]);
    expect(component.loadedCount).toBe(3);
    expect(stub.loadChildren).not.toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('refreshes root, clearing filter and selection', async () => {
    const oldRoot = makeNode(makeItem('Old', { key: 'old' }));
    const newRoot = makeNode(makeItem('New', { key: 'new' }));
    const loadRoot = jasmine.createSpy('loadRoot')
      .and.returnValues(Promise.resolve([oldRoot]), Promise.resolve([newRoot]));
    const { component } = createComponent({ loadRoot });
    await component.ngOnInit();
    component.onSelectionChange(oldRoot);
    component.onFilterChange('old');
    expect(component.filterTerm).toBe('old');

    await component.onRefresh();

    expect(loadRoot).toHaveBeenCalledTimes(2);
    expect(loadRoot).toHaveBeenCalledWith(false);
    expect(component.filterTerm).toBe('');
    expect(component.selectedNode).toBeNull();
    expect(component.visibleNodes.map(n => n.label)).toEqual(['New']);
    expect(component.rootCount).toBe(1);
    component.ngOnDestroy();
  });
});

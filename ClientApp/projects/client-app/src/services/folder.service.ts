import { Injectable, Optional, SkipSelf } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { MessageService, TreeNode } from 'primeng/api';
import { HttpClient } from '@angular/common/http';
import * as FOLDER_DB from "../db/folderDB";
import { ExProps, infoType } from "../db/ExProps";

export interface FolderNodeData {
  item: FOLDER_DB.FileSystemObject;
  name: string;
  fullPath: string;
  level: number;
  isFolder: boolean;
  hasSubDirs: boolean;
  parentKey: string | null;
}

export function toFolderNodeData(item: FOLDER_DB.FileSystemObject): FolderNodeData {
  let fullPath: string;
  try {
    fullPath = item.fullPath ?? item.Name;
  }
  catch {
    fullPath = item.Name;
  }
  return {
    item,
    name: item.Name,
    fullPath,
    level: item.Level,
    isFolder: !!item.IsFolder,
    hasSubDirs: !!item.HasSubDirs,
    parentKey: item.ParentKey ?? null
  };
}

export function toFolderTreeNode(item: FOLDER_DB.FileSystemObject): TreeNode<FolderNodeData> {
  const data = toFolderNodeData(item);
  const isBranch = data.isFolder && data.hasSubDirs;
  return {
    key: item.Key,
    label: data.name,
    data,
    icon: data.isFolder ? undefined : 'pi pi-file',
    collapsedIcon: data.isFolder ? 'pi pi-folder' : undefined,
    expandedIcon: data.isFolder ? 'pi pi-folder-open' : undefined,
    leaf: !isBranch,
    expanded: false,
    selectable: true
  };
}

export function mapFolderItemsToNodes(items: FOLDER_DB.FileSystemObject[]): TreeNode<FolderNodeData>[] {
  return (items ?? []).map(item => toFolderTreeNode(item));
}

/**
 * Builds a nested tree from a single ReadAll response using ParentKey -> Key links.
 * All keys in one response are consistent, so the whole tree can be expanded safely.
 */
export function buildFolderTree(items: FOLDER_DB.FileSystemObject[], expanded = true): TreeNode<FolderNodeData>[] {
  const list = items ?? [];
  const nodeByKey = new Map<string, TreeNode<FolderNodeData>>();
  for (const item of list) {
    nodeByKey.set(item.Key, toFolderTreeNode(item));
  }

  const roots: TreeNode<FolderNodeData>[] = [];
  for (const item of list) {
    const node = nodeByKey.get(item.Key)!;
    const parent = item.ParentKey ? nodeByKey.get(item.ParentKey) : undefined;
    if (parent) {
      if (!parent.children) {
        parent.children = [];
      }
      parent.children.push(node);
      parent.leaf = false;
    }
    else {
      roots.push(node);
    }
  }

  if (expanded) {
    const expandAll = (nodes: TreeNode<FolderNodeData>[]) => {
      for (const node of nodes) {
        if (node.children && node.children.length > 0) {
          node.expanded = true;
          expandAll(node.children);
        }
      }
    };
    expandAll(roots);
  }
  return roots;
}

export interface IOptions {
  service_url: string;
}

@Injectable({
  providedIn: 'root',
})
export class FolderService {
  private readonly _isLoading = new BehaviorSubject<boolean>(false);
  private readonly _error = new BehaviorSubject<string | null>(null);
  private _dbSet: FOLDER_DB.FileSystemObjectDb | null = null;
  private _dbContext: FOLDER_DB.DbContext;
  private _initPromise: Promise<void>;
  private pendingLoads = 0;

  readonly isLoading$: Observable<boolean> = this._isLoading.asObservable();
  readonly error$: Observable<string | null> = this._error.asObservable();

  constructor(
    @Optional() @SkipSelf() existingService: FolderService,
    private readonly http: HttpClient,
    private readonly messageService: MessageService) {
    if (existingService) {
      throw Error(
        'The service has already been provided in the app. Avoid providing it again in child modules'
      );
    }
    const self = this, options: IOptions = { service_url: "/api/folders" };

    this._dbContext = new FOLDER_DB.DbContext();
    this._initPromise = this._dbContext.initialize({
      serviceUrl: options.service_url,
      http: http
    }).then(() => {
      self._dbSet = self._dbContext.dbSets.FileSystemObject;

      self._dbSet.defineFullPathField(function (item) {
        return self.getFullPath(item);
      });

      self._dbSet.defineExtraPropsField(function (item) {
        let res = <ExProps>item._aspect.getCustomVal("exprop");
        if (!res) {
          res = new ExProps(item, self._dbContext);
          item._aspect.setCustomVal("exprop", res);
        }
        return res;
      });
    }).catch(err => {
      this.notifyError(err);
      throw err;
    });
  }

  private _getFullPath(item: FOLDER_DB.FileSystemObject, path: string | null): string {
    let part: string;
    if (!path) {
      part = '';
    }
    else {
      part = '\\' + path;
    }
    const parent = <FOLDER_DB.FileSystemObject>this._dbContext.associations.getChildToParent().getParentItem(item);
    if (!parent) {
      return item.Name + part;
    }
    else {
      return this._getFullPath(parent, item.Name + part);
    }
  }

  getFullPath(item: FOLDER_DB.FileSystemObject): string {
    return this._getFullPath(item, null);
  }

  private requireDbSet(): FOLDER_DB.FileSystemObjectDb {
    if (!this._dbSet) {
      throw new Error('Folder service is not initialized');
    }
    return this._dbSet;
  }

  private beginLoad(): void {
    this.pendingLoads += 1;
    if (!this._isLoading.value) {
      this._isLoading.next(true);
    }
  }

  private endLoad(): void {
    this.pendingLoads = Math.max(0, this.pendingLoads - 1);
    if (this.pendingLoads === 0) {
      this._isLoading.next(false);
    }
  }

  async loadRoot(includeFiles: boolean): Promise<TreeNode<FolderNodeData>[]> {
    const dbSet = this.requireDbSet();
    this.beginLoad();
    try {
      const query = dbSet.createReadRootQuery({ includeFiles, infoType });
      query.isClearPrevData = true;
      const res = await query.load();
      this._error.next(null);
      return mapFolderItemsToNodes(res.items ?? []);
    }
    catch (err) {
      this.notifyError(err);
      throw err;
    }
    finally {
      this.endLoad();
    }
  }

  async loadChildren(parentItem: FOLDER_DB.FileSystemObject, includeFiles: boolean): Promise<TreeNode<FolderNodeData>[]> {
    const dbSet = this.requireDbSet();
    this.beginLoad();
    try {
      const query = dbSet.createReadChildrenQuery({
        parentKey: parentItem.Key,
        level: parentItem.Level + 1,
        path: parentItem.fullPath ?? '',
        includeFiles,
        infoType
      });
      query.isClearPrevData = false;
      const res = await query.load();
      this._error.next(null);
      return mapFolderItemsToNodes(res.items ?? []);
    }
    catch (err) {
      this.notifyError(err);
      throw err;
    }
    finally {
      this.endLoad();
    }
  }

  async loadAll(includeFiles: boolean): Promise<TreeNode<FolderNodeData>[]> {
    const dbSet = this.requireDbSet();
    this.beginLoad();
    try {
      const query = dbSet.createReadAllQuery({ includeFiles, infoType });
      query.isClearPrevData = true;
      const res = await query.load();
      this._error.next(null);
      return buildFolderTree(res.items ?? []);
    }
    catch (err) {
      this.notifyError(err);
      throw err;
    }
    finally {
      this.endLoad();
    }
  }

  private errorText(error: unknown): string {
    if (error instanceof Error) {
      return error.message || error.name;
    }
    if (error && typeof error === 'object' && 'message' in error) {
      return String((error as { message: unknown }).message);
    }
    return String(error);
  }

  private notifyError(error: unknown): void {
    const detail = this.errorText(error);
    this._error.next(detail);
    this.messageService.add({
      severity: 'error',
      summary: 'Folder request failed',
      detail,
      life: 8000
    });
  }

  get initPromise(): Promise<void> {
    return this._initPromise;
  }
  get dbContext() { return this._dbContext; }
  get dbSet() { return this._dbSet; }
}

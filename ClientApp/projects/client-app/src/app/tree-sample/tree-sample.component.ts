import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { TreeNode } from 'primeng/api';
import { FolderNodeData, FolderService } from '../../services/folder.service';

function cloneTreeNode(node: TreeNode<FolderNodeData>): TreeNode<FolderNodeData> {
  return {
    ...node,
    children: node.children ? node.children.map(cloneTreeNode) : node.children
  };
}

/**
 * Filters loaded tree nodes by label (case-insensitive).
 * Matching nodes keep their loaded subtree; ancestors of matches are included and expanded.
 */
export function filterTreeNodes(nodes: TreeNode<FolderNodeData>[], term: string): TreeNode<FolderNodeData>[] {
  const filterText = (term ?? '').trim().toLowerCase();
  if (!filterText) {
    return nodes;
  }
  const filterLevel = (list: TreeNode<FolderNodeData>[]): TreeNode<FolderNodeData>[] => {
    const result: TreeNode<FolderNodeData>[] = [];
    for (const node of list) {
      const label = (node.label ?? node.data?.name ?? '').toLowerCase();
      const selfMatched = label.includes(filterText);
      const filteredChildren = node.children ? filterLevel(node.children) : undefined;
      if (selfMatched) {
        result.push(cloneTreeNode(node));
      }
      else if (filteredChildren && filteredChildren.length > 0) {
        result.push({ ...node, children: filteredChildren, expanded: true });
      }
    }
    return result;
  };
  return filterLevel(nodes);
}

function findNodeByKey(nodes: TreeNode<FolderNodeData>[], key: string | undefined): TreeNode<FolderNodeData> | null {
  if (!key) {
    return null;
  }
  for (const node of nodes) {
    if (node.key === key) {
      return node;
    }
    if (node.children) {
      const found = findNodeByKey(node.children, key);
      if (found) {
        return found;
      }
    }
  }
  return null;
}

function countNodes(nodes: TreeNode<FolderNodeData>[]): number {
  let total = 0;
  for (const node of nodes) {
    total += 1;
    if (node.children?.length) {
      total += countNodes(node.children);
    }
  }
  return total;
}

function collapseNodes(nodes: TreeNode<FolderNodeData>[]): void {
  for (const node of nodes) {
    node.expanded = false;
    if (node.children?.length) {
      collapseNodes(node.children);
    }
  }
}

@Component({
  standalone: false,
  selector: 'app-tree-sample',
  templateUrl: './tree-sample.component.html',
  styleUrls: ['./tree-sample.component.scss']
})
export class TreeSampleComponent implements OnInit, OnDestroy {
  initialized = false;
  isLoading = false;
  includeFiles = false;
  filterTerm = '';
  nodes: TreeNode<FolderNodeData>[] = [];
  visibleNodes: TreeNode<FolderNodeData>[] = [];
  selectedNode: TreeNode<FolderNodeData> | null = null;
  rootCount = 0;
  loadedCount = 0;

  private isDestroyed = false;

  constructor(
    private readonly folderService: FolderService,
    private readonly cdr: ChangeDetectorRef
  ) { }

  async ngOnInit(): Promise<void> {
    try {
      await this.folderService.initPromise;
      await this.loadRoot({ clearFilter: true });
    }
    catch {
      // errors are reported by FolderService
    }
    finally {
      this.initialized = true;
      if (!this.isDestroyed) {
        this.cdr.markForCheck();
      }
    }
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
  }

  get selectedData(): FolderNodeData | null {
    return this.selectedNode?.data ?? null;
  }

  get breadcrumbParts(): string[] {
    return (this.selectedData?.fullPath ?? '')
      .split(/[\\/]+/)
      .filter(part => part.length > 0);
  }

  get selectedChildCount(): number | null {
    const children = this.selectedNode?.children;
    return children ? children.length : null;
  }

  onSelectionChange(selection: TreeNode<any> | TreeNode<any>[] | null | undefined): void {
    const node = Array.isArray(selection) ? null : (selection ?? null);
    this.selectedNode = node as TreeNode<FolderNodeData> | null;
    if (!this.isDestroyed) {
      this.cdr.markForCheck();
    }
  }

  async onRefresh(): Promise<void> {
    await this.loadRoot({ clearFilter: true });
  }

  async onIncludeFilesChange(includeFiles: boolean): Promise<void> {
    if (this.isLoading) {
      return;
    }
    const previous = this.includeFiles;
    this.includeFiles = includeFiles;
    const ok = await this.loadRoot({ clearFilter: false });
    if (!ok) {
      this.includeFiles = previous;
      if (!this.isDestroyed) {
        this.cdr.markForCheck();
      }
    }
  }

  async onExpandAll(): Promise<void> {
    if (this.isLoading) {
      return;
    }
    this.isLoading = true;
    if (!this.isDestroyed) {
      this.cdr.markForCheck();
    }
    try {
      const nodes = await this.folderService.loadAll(this.includeFiles);
      this.nodes = nodes;
      this.selectedNode = null;
      this.refreshDisplayNodes();
    }
    catch {
      // keep the previous tree on failure
    }
    finally {
      this.isLoading = false;
      if (!this.isDestroyed) {
        this.cdr.markForCheck();
      }
    }
  }

  onCollapseAll(): void {
    collapseNodes(this.nodes);
    this.refreshDisplayNodes();
  }

  onFilterChange(term: string): void {
    this.filterTerm = term ?? '';
    this.refreshDisplayNodes();
  }

  clearFilter(): void {
    this.filterTerm = '';
    this.refreshDisplayNodes();
  }

  async onNodeExpand(event: { node: TreeNode<FolderNodeData> }): Promise<void> {
    const node = this.resolveNode(event.node);
    if (!node || node.leaf) {
      return;
    }
    node.expanded = true;
    if (!node.children) {
      await this.loadChildrenForNode(node);
    }
    else {
      this.refreshDisplayNodes();
    }
  }

  onNodeCollapse(event: { node: TreeNode<FolderNodeData> }): void {
    const node = this.resolveNode(event.node);
    if (!node) {
      return;
    }
    node.expanded = false;
    this.refreshDisplayNodes();
  }

  onNodeDblClick(node: TreeNode<FolderNodeData>, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.isLoading || !node.data?.isFolder) {
      return;
    }
    if (node.expanded) {
      this.onNodeCollapse({ node });
    }
    else {
      void this.onNodeExpand({ node });
    }
  }

  private resolveNode(node: TreeNode<FolderNodeData> | null | undefined): TreeNode<FolderNodeData> | null {
    if (!node) {
      return null;
    }
    if (!node.key) {
      return node;
    }
    return findNodeByKey(this.nodes, node.key) ?? node;
  }

  private async loadChildrenForNode(node: TreeNode<FolderNodeData>): Promise<void> {
    if (node.loading || !node.data) {
      return;
    }
    node.loading = true;
    this.refreshDisplayNodes();
    try {
      const children = await this.folderService.loadChildren(node.data.item, this.includeFiles);
      node.children = children;
      if (children.length === 0) {
        node.leaf = true;
        node.expanded = false;
      }
      else {
        node.leaf = false;
        node.expanded = true;
      }
    }
    catch {
      node.expanded = false;
    }
    finally {
      node.loading = false;
      if (!this.isDestroyed) {
        this.refreshDisplayNodes();
      }
    }
  }

  private async loadRoot(options: { clearFilter: boolean }): Promise<boolean> {
    if (this.isLoading) {
      return false;
    }
    this.isLoading = true;
    if (!this.isDestroyed) {
      this.cdr.markForCheck();
    }
    try {
      const nodes = await this.folderService.loadRoot(this.includeFiles);
      this.nodes = nodes;
      this.selectedNode = null;
      if (options.clearFilter) {
        this.filterTerm = '';
      }
      this.refreshDisplayNodes();
      return true;
    }
    catch {
      return false;
    }
    finally {
      this.isLoading = false;
      if (!this.isDestroyed) {
        this.cdr.markForCheck();
      }
    }
  }

  private refreshDisplayNodes(): void {
    this.visibleNodes = [...filterTreeNodes(this.nodes, this.filterTerm)];
    const selectedKey = this.selectedNode?.key;
    if (selectedKey) {
      this.selectedNode = findNodeByKey(this.visibleNodes, selectedKey);
    }
    else {
      this.selectedNode = null;
    }
    this.rootCount = this.nodes.length;
    this.loadedCount = countNodes(this.nodes);
    if (!this.isDestroyed) {
      this.cdr.markForCheck();
    }
  }
}

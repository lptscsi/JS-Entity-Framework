/** The MIT License (MIT) Copyright(c) 2016-present Maxim V.Tsapov */
import { BaseObject } from "../jriapp_shared";
import { runAll } from "../jriapp_shared/utils/run-all";
import { TDataQuery } from "./dataquery";
import { ICachedPage, IEntityItem } from "./int";

interface CachedRow {
  key: string;
  values: object;
}

interface StoredPage {
  info: ICachedPage;
  rows: CachedRow[];
}

/** DataCache keeps pages and keyed records for a single query. */
export class DataCache extends BaseObject {
  private readonly _pages = new Map<number, StoredPage>();
  // Set insertion order preserves the last surviving write, including duplicates on one page.
  private readonly _owners = new Map<string, Set<CachedRow>>();
  private _totalCount = 0;

  constructor(private readonly _query: TDataQuery) {
    super();
  }

  /** Releases cached rows and page information. */
  override dispose(): void {
    if (this.getIsDisposed()) {
      return;
    }
    this.setDisposing();
    runAll(() => this.clear(), () => super.dispose());
  }

  private _createEntity(row: CachedRow): IEntityItem {
    return this._query.dbSet.createEntityFromObj(row.values, row.key);
  }

  private _release(rows: CachedRow[]): void {
    for (const row of rows) {
      const owners = this._owners.get(row.key)!;
      owners.delete(row);
      if (!owners.size) {
        this._owners.delete(row.key);
      }
    }
  }

  /** Drops cached pages and record lookups. */
  clear(): void {
    this._pages.clear();
    this._owners.clear();
  }

  /** Returns page metadata or undefined on a miss, as in the original API. */
  getPage(pageIndex: number): ICachedPage {
    return this._pages.get(pageIndex)?.info!;
  }

  /** Reconstructs fresh entities in the order they were cached. */
  getPageItems(pageIndex: number): IEntityItem[] {
    return this._pages.get(pageIndex)?.rows.map(row => this._createEntity(row)) ?? [];
  }

  /** Replaces a page, or evicts it when the supplied list is empty. */
  setPageItems(pageIndex: number, items: IEntityItem[]): void {
    const rows = items.map(item => ({ key: item._key, values: item._aspect.vals }));
    this.deletePage(pageIndex);
    if (!rows.length) {
      return;
    }
    const info = { pageIndex, keys: rows.map(row => row.key) };
    this._pages.set(pageIndex, { info, rows });
    for (const row of rows) {
      let owners = this._owners.get(row.key);
      if (!owners) {
        owners = new Set<CachedRow>();
        this._owners.set(row.key, owners);
      }
      owners.add(row);
    }
  }

  /** Evicts only the rows owned by this page. */
  deletePage(pageIndex: number): void {
    const page = this._pages.get(pageIndex);
    if (page) {
      this._release(page.rows);
      this._pages.delete(pageIndex);
    }
  }

  /** Checks whether the requested page is already cached. */
  hasPage(pageIndex: number): boolean {
    return this._pages.has(pageIndex);
  }

  /** Reconstructs the most recently cached occurrence still present on any page. */
  getItemByKey(key: string): IEntityItem | null {
    let latest: CachedRow | undefined;
    for (const row of this._owners.get(key) ?? []) {
      latest = row;
    }
    return latest ? this._createEntity(latest) : null;
  }

  /** Chooses the range to request around a page, accounting for nearby cached pages. */
  getNextRange(pageIndex: number): {
    /** First page index to fetch. */
    start: number;
    /** Last page index in the range. */
    end: number;
    /** Number of pages to request together. */
    cnt: number;
  } {
    const batch = Math.max(1, this.loadPageCount);
    const count = this._pageCount;
    const centered = pageIndex - Math.floor((batch - 1) / 2);
    // A page outside the last reported count may be valid after new rows arrive.
    const bounded = pageIndex < count;
    let start = Math.max(0, bounded ? Math.min(centered, count - batch) : centered);

    // Only a predecessor inside the candidate batch can move its start.
    for (let index = pageIndex - 1; index >= start; index--) {
      if (this.hasPage(index)) {
        start = index + 1;
        break;
      }
    }
    const cnt = bounded ? Math.min(batch, count - start) : batch;
    return { start, end: start + cnt - 1, cnt };
  }

  /** Replaces exactly the requested pages, evicting missing rows in a short response. */
  fill(startIndex: number, items: IEntityItem[], requestedPages = this.loadPageCount): void {
    const size = this.pageSize;
    if (size <= 0) {
      return;
    }
    for (let offset = 0; offset < requestedPages; offset++) {
      const first = offset * size;
      this.setPageItems(startIndex + offset, items.slice(first, first + size));
    }
  }

  private _trimToTotal(total: number): void {
    const size = this.pageSize;
    if (size <= 0) {
      return;
    }
    for (const [index, page] of this._pages) {
      const remaining = total - index * size;
      if (remaining <= 0) {
        this.deletePage(index);
      } else if (remaining < page.rows.length) {
        this._release(page.rows.splice(remaining));
        page.info.keys.length = remaining;
      }
    }
  }

  /** Returns a diagnostic label for this object. */
  override toString(): string {
    return "DataCache";
  }
  /** Number of pages implied by the total row count. */
  get _pageCount(): number {
    const size = this.pageSize;
    return size > 0 && this.totalCount > 0 ? Math.ceil(this.totalCount / size) : 0;
  }

  /** Maximum number of records on one page. */
  get pageSize(): number {
    return this._query.pageSize;
  }
  /** Number of pages fetched together on a cache miss. */
  get loadPageCount(): number {
    return this._query.loadPageCount;
  }
  /** Number of matching records across pages. Assigning null or undefined resets it to zero. */
  get totalCount(): number {
    return this._totalCount;
  }
  set totalCount(v: number) {
    if (Number.isSafeInteger(v) && v >= 0 && (v < this._totalCount || !this._totalCount)) {
      this._trimToTotal(v);
    }
    v ??= 0;
    if (v !== this._totalCount) {
      this._totalCount = v;
      this.objEvents.raiseProp("totalCount");
    }
  }
  /** Number of pages currently held in the cache. */
  get cacheSize(): number {
    return this._pages.size;
  }
}

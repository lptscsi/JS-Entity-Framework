import type { DataQuery } from './dataquery';
import type { DbSet } from './dbset';
import type { IEntityItem, IErrorInfo, IQueryResult } from './int';

export class ServiceFailure extends Error {
  constructor(readonly details: Partial<IErrorInfo>, override readonly cause?: unknown) {
    super(details.message || 'Operation failed');
  }
  get code() { return this.details.code; }
}

/** A page has its own identity map, selection and edit journal. */
export class QueryResult<T extends IEntityItem = IEntityItem, O = unknown> {
  readonly set: DbSet<T>;
  readonly ready: Promise<IQueryResult<T,O>>;
  loading = true;
  disposed = false;
  /** A sibling saved this set. Reload clean pages and review pending edits before resubmitting. */
  stale = false;
  private readonly changedKeys = new Set<string>();
  _invalidate(keys: string[]) {
    this.stale = true;
    for (const key of keys) if (this.set.getItemByKey(key)) this.changedKeys.add(key);
  }
  get needsReview() {
    return this.set.isHasChanges && this.set._getInternal().getChanges().some(row => this.changedKeys.has(row.clientKey));
  }
  private saving?: Promise<void>;
  private readonly untrack: () => void;
  constructor(private readonly query: DataQuery<T,unknown,O>) {
    this.set = query.dbSet._resultSet();
    this.untrack = this.set.dbContext._trackResult(this);
    this.ready = query.dbSet.dbContext._loadResult(query, this.set)
      .finally(() => this.loading = false);
  }
  get rows() { return this.set.items; }
  get selected() { return this.set.currentItem; }
  set selected(value) { this.set.currentItem = value; }
  submit() {
    if (this.disposed || this.loading) throw new Error('Result is unavailable');
    if (this.needsReview) return Promise.reject(new ServiceFailure({
      code:'RecordConflict', message:'Review changes against a fresh page before submitting.'
    }));
    return this.saving ??= this.set.dbContext.submitResult(this.set).finally(() => this.saving = undefined);
  }
  rejectChanges() { this.set.rejectChanges(); }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.untrack();
    this.query.dispose();
    this.set.dispose();
  }
}

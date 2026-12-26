import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { BehaviorSubject, Observable, Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { PaginatorState } from 'primeng/paginator';
import { Table } from 'primeng/table';
import { DbSet, IErrors, IFieldInfo, Utils } from 'jriapp-lib';
import {
  DYNAMIC_DBSET_NAME,
  DynamicFieldDef,
  DynamicRecord,
  DynamicService,
  formatDynamicValue,
  getErrorText,
  getPrimaryKeyField,
  getSearchableFields
} from '../../../services/dynamic.service';
import { DynamicRecordDialogMode } from './dynamic-record-dialog/dynamic-record-dialog.component';

@Component({
  standalone: false,
  selector: 'app-dynamic',
  templateUrl: './dynamic.component.html',
  styleUrls: ['./dynamic.component.scss']
})
export class DynamicComponent implements OnInit, OnDestroy {
  @ViewChild('dt') dt!: Table;

  initialized$: Observable<boolean> = new BehaviorSubject<boolean>(false);

  dbSet: DbSet | null = null;
  selectedRecord: DynamicRecord | null = null;
  fields: IFieldInfo[] = [];
  searchFields: IFieldInfo[] = [];

  searchField = '';
  searchTerm = '';
  pageIndex = 0;
  pageSize = 50;
  offset = 0;

  changeCount = 0;
  isSubmitting = false;
  isBusy = false;
  totalCount = 0;

  dialogVisible = false;
  dialogMode: DynamicRecordDialogMode = 'edit';
  editItem: DynamicRecord | null = null;

  schemaVisible = false;
  schemaBusy = false;
  schemaError = '';

  showMetadata = false;
  metadataJson = '';

  private uniqueID = '';
  private sortState: { field: string; order: number } | null = null;
  private readonly searchSubject = new Subject<string>();
  private readonly subs = new Subscription();

  constructor(
    private readonly dynamicService: DynamicService,
    private readonly confirmService: ConfirmationService,
    private readonly messageService: MessageService,
    private readonly cdr: ChangeDetectorRef
  ) { }

  async ngOnInit(): Promise<void> {
    const initialized = new BehaviorSubject<boolean>(false);
    this.initialized$ = initialized;
    this.uniqueID = Utils.core.getNewID('dynamic-workspace');

    this.subs.add(this.dynamicService.changeCount$.subscribe(count => {
      this.changeCount = count;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.dynamicService.isSubmitting$.subscribe(value => {
      this.isSubmitting = value;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.dynamicService.isBusy$.subscribe(value => {
      this.isBusy = value;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.dynamicService.totalCount$.subscribe(count => {
      this.totalCount = count;
      this.cdr.markForCheck();
    }));
    this.subs.add(this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged()
    ).subscribe(term => {
      this.dynamicService.setSearch(term);
      this.reloadFirstPage();
    }));

    try {
      await this.dynamicService.initPromise;
      this.bindDbSetEvents();
      this.refreshFields();
      this.searchField = this.dynamicService.setSearchField(this.searchField);
      await this.dynamicService.load(0, this.pageSize);
    }
    catch {
      // the service reports initialization/load failures through the global error toast
    }
    this.refreshViewState();
    initialized.next(true);
  }

  ngOnDestroy(): void {
    if (this.dbSet) {
      try {
        this.dbSet.objEvents.offNS(this.uniqueID + '-dbset');
      }
      catch {
        // set may already be disposed
      }
    }
    this.subs.unsubscribe();
  }

  private bindDbSetEvents(): void {
    const ns = this.uniqueID + '-dbset';
    if (this.dbSet) {
      try {
        this.dbSet.objEvents.offNS(ns);
      }
      catch {
        // old set may be disposed
      }
    }
    const dbSet = this.dynamicService.dbSet;
    this.dbSet = dbSet;
    if (!dbSet) {
      return;
    }
    const refresh = () => this.cdr.markForCheck();
    dbSet.addOnErrorsChanged(() => refresh(), ns);
    dbSet.addOnStatusChanged(() => refresh(), ns);
    dbSet.addOnCollChanged(() => refresh(), ns);
    dbSet.addOnLoaded(() => refresh(), ns);
  }

  private refreshFields(): void {
    this.fields = this.dynamicService.fields;
    this.searchFields = getSearchableFields(this.fields);
    if (!this.searchFields.some(f => f.fieldName === this.searchField)) {
      this.searchField = this.searchFields[0]?.fieldName ?? '';
    }
    this.metadataJson = this.buildMetadataJson();
  }

  private buildMetadataJson(): string {
    try {
      return JSON.stringify(this.dynamicService.metadata, null, 2) ?? '';
    }
    catch {
      return '';
    }
  }

  private refreshViewState(): void {
    this.totalCount = this.dynamicService.totalCount;
    this.cdr.markForCheck();
  }

  get dbSetName(): string {
    return DYNAMIC_DBSET_NAME;
  }

  get primaryKeyField(): string {
    return getPrimaryKeyField(this.fields);
  }

  get minTableWidth(): string {
    return `${Math.max(40, this.fields.length * 9 + 14)}rem`;
  }

  get hasChanges(): boolean {
    return this.changeCount > 0 || this.dynamicService.isHasChanges;
  }

  get submitLabel(): string {
    return this.changeCount > 0 ? `Submit changes (${this.changeCount})` : 'Submit changes';
  }

  cellText(record: DynamicRecord, field: IFieldInfo): string {
    return formatDynamicValue(record[field.fieldName], field.dataType);
  }

  isNumericField(field: IFieldInfo): boolean {
    return field.dataType === 'Integer' || field.dataType === 'Decimal' || field.dataType === 'Float';
  }

  statusLabel(record: DynamicRecord): string {
    switch (record._aspect.status) {
      case 'Added': return 'New';
      case 'Updated': return 'Edited';
      case 'Deleted': return 'Deleted';
      default: return '';
    }
  }

  statusSeverity(record: DynamicRecord): 'success' | 'info' | 'danger' | 'secondary' {
    switch (record._aspect.status) {
      case 'Added': return 'success';
      case 'Updated': return 'info';
      case 'Deleted': return 'danger';
      default: return 'secondary';
    }
  }

  isDeleted(record: DynamicRecord): boolean {
    return record._aspect.isDeleted;
  }

  hasRowErrors(record: DynamicRecord): boolean {
    try {
      return !!this.dynamicService.dbSet.errors.getErrors(record as any);
    }
    catch {
      return false;
    }
  }

  rowErrorText(record: DynamicRecord): string {
    try {
      const errs = this.dynamicService.dbSet.errors.getErrors(record as any) as IErrors | undefined;
      if (!errs) {
        return '';
      }
      return Object.keys(errs)
        .map(key => key === '*' ? errs[key].join(' ') : `${key}: ${errs[key].join(', ')}`)
        .join('; ');
    }
    catch {
      return '';
    }
  }

  recordLabel(record: DynamicRecord | null | undefined): string {
    if (!record) {
      return 'this record';
    }
    const stringField = this.fields.find(f => f.dataType === 'String' && !f.isReadOnly && f.fieldType === 'None');
    if (stringField) {
      const value = record[stringField.fieldName];
      if (value !== null && value !== undefined && String(value).trim()) {
        return String(value);
      }
    }
    const id = record[this.primaryKeyField];
    return id !== null && id !== undefined ? `#${id}` : 'this record';
  }

  private reloadFirstPage(): void {
    this.pageIndex = 0;
    this.offset = 0;
    this.dynamicService.load(0, this.pageSize).catch(() => undefined);
  }

  onSearchChange(term: string): void {
    this.searchTerm = term ?? '';
    this.searchSubject.next(this.searchTerm);
  }

  onSearchFieldChange(field: string): void {
    this.searchField = this.dynamicService.setSearchField(field);
    if (this.searchTerm) {
      this.reloadFirstPage();
    }
  }

  onClearSearch(): void {
    this.searchTerm = '';
    this.dynamicService.setSearch('');
    this.reloadFirstPage();
  }

  customSort(event: SortEvent): void {
    const field = event.field;
    const order = event.order;
    if (!field || order === undefined) {
      return;
    }
    if (this.hasChanges) {
      this.confirmDiscard(
        'Sorting discards unsaved changes. Continue?',
        () => {
          this.dynamicService.reject();
          this.applySort(field, order);
        },
        () => this.restoreSortIndicator()
      );
      return;
    }
    this.applySort(field, order);
  }

  private applySort(field: string, order: number): void {
    this.sortState = { field, order };
    this.pageIndex = 0;
    this.offset = 0;
    this.dynamicService.sortChanged(field, order).catch(() => undefined);
  }

  private restoreSortIndicator(): void {
    const dt = this.dt as any;
    if (!dt) {
      return;
    }
    dt.sortField = this.sortState?.field;
    dt.sortOrder = this.sortState?.order;
    this.cdr.detectChanges();
  }

  onPageChange(event: PaginatorState): void {
    const first = event.first ?? 0;
    const rows = event.rows ?? this.pageSize;
    const page = event.page ?? 0;
    const apply = () => {
      this.offset = first;
      this.pageSize = rows;
      this.pageIndex = page;
      this.dynamicService.load(page, rows).catch(() => undefined);
    };
    if (this.hasChanges) {
      this.confirmDiscard(
        'Changing page discards unsaved changes. Continue?',
        () => {
          this.dynamicService.reject();
          apply();
        },
        () => this.restorePaginator()
      );
      return;
    }
    apply();
  }

  private restorePaginator(): void {
    const first = this.offset;
    const rows = this.pageSize;
    this.offset = first === 0 ? 1 : first - 1;
    this.cdr.detectChanges();
    this.offset = first;
    this.pageSize = rows;
    this.cdr.detectChanges();
  }

  private confirmDiscard(message: string, accept: () => void, dismiss?: () => void): void {
    this.confirmService.confirm({
      message,
      header: 'Unsaved changes',
      icon: 'pi pi-exclamation-triangle',
      accept: () => accept(),
      reject: () => dismiss?.()
    });
  }

  onNewRecord(): void {
    if (this.isSubmitting) {
      return;
    }
    const item = this.dynamicService.newRecord();
    this.editItem = item;
    this.dialogMode = 'create';
    this.dialogVisible = true;
  }

  onEditRecord(record: DynamicRecord): void {
    if (!record || record._aspect.isDeleted || this.isSubmitting) {
      return;
    }
    if (!record._aspect.isEditing) {
      const started = record._aspect.beginEdit();
      if (!started && !record._aspect.isEditing) {
        this.messageService.add({
          severity: 'warn',
          summary: 'Edit',
          detail: 'Another record is currently being edited.'
        });
        return;
      }
    }
    this.editItem = record;
    this.dialogMode = 'edit';
    this.dialogVisible = true;
  }

  onRowDoubleClick(record: DynamicRecord): void {
    this.onEditRecord(record);
  }

  onDialogSaved(item: DynamicRecord): void {
    const label = this.recordLabel(item);
    const detail = item._aspect.isNew
      ? `"${label}" was added locally. Submit changes to save it.`
      : `"${label}" was updated locally. Submit changes to save it.`;
    this.messageService.add({ severity: 'info', summary: 'Record saved locally', detail });
    this.cdr.detectChanges();
  }

  onDialogCancelled(): void {
    this.cdr.detectChanges();
  }

  onDeleteRecord(record: DynamicRecord): void {
    this.confirmDelete(record);
  }

  onDialogDeleteRequested(record: DynamicRecord): void {
    this.confirmDelete(record, () => {
      if (this.dialogVisible && this.editItem === record) {
        this.dialogVisible = false;
      }
    });
  }

  private confirmDelete(record: DynamicRecord, onDeleted?: () => void): void {
    if (!record || record._aspect.isDeleted || this.isSubmitting) {
      return;
    }
    this.confirmService.confirm({
      message: `Delete "${this.recordLabel(record)}"?`,
      header: 'Delete record',
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        if (record._aspect.isEditing) {
          record._aspect.cancelEdit();
        }
        const ok = this.dynamicService.deleteRecord(record);
        if (ok) {
          onDeleted?.();
          const detail = record._aspect.isDetached
            ? 'The new record was discarded.'
            : 'The record is marked for deletion. Submit changes to delete it.';
          this.messageService.add({ severity: 'info', summary: 'Record deleted', detail });
          this.cdr.detectChanges();
        }
      }
    });
  }

  onRefresh(): void {
    if (this.hasChanges || this.isSubmitting || this.isBusy) {
      return;
    }
    this.dynamicService.refreshCurrentPage().catch(() => undefined);
  }

  onSubmit(): void {
    if (!this.hasChanges || this.isSubmitting) {
      return;
    }
    const count = this.changeCount;
    this.confirmService.confirm({
      message: `Save ${count} pending change${count === 1 ? '' : 's'} to the server?`,
      header: 'Submit changes',
      icon: 'pi pi-check-circle',
      accept: () => {
        this.dynamicService.submit().catch(() => undefined);
      }
    });
  }

  onReject(): void {
    if (!this.hasChanges || this.isSubmitting) {
      return;
    }
    this.confirmService.confirm({
      message: 'Discard all unsaved changes?',
      header: 'Reject changes',
      icon: 'pi pi-exclamation-triangle',
      accept: () => {
        if (this.dialogVisible) {
          this.dialogVisible = false;
        }
        this.dynamicService.reject();
        this.messageService.add({ severity: 'info', summary: 'Changes discarded' });
        this.cdr.detectChanges();
      }
    });
  }

  onOpenSchema(): void {
    this.schemaError = '';
    this.schemaVisible = true;
  }

  onAddField(def: DynamicFieldDef): void {
    this.runSchemaChange(() => this.dynamicService.addField(def));
  }

  onRemoveField(fieldName: string): void {
    this.runSchemaChange(() => this.dynamicService.removeField(fieldName));
  }

  onResetSchema(): void {
    this.confirmService.confirm({
      message: 'Reset the schema and sample rows to their seeded state?',
      header: 'Reset schema',
      icon: 'pi pi-exclamation-triangle',
      accept: () => this.runSchemaChange(() => this.dynamicService.resetSchema())
    });
  }

  private runSchemaChange(operation: () => Promise<any>): void {
    if (this.schemaBusy) {
      return;
    }
    const run = async () => {
      this.schemaBusy = true;
      this.schemaError = '';
      this.cdr.markForCheck();
      try {
        if (this.hasChanges) {
          this.dynamicService.reject();
        }
        if (this.dialogVisible) {
          this.dialogVisible = false;
        }
        await operation();
        await this.dynamicService.reinitialize();
        this.searchTerm = '';
        this.sortState = null;
        this.refreshFields();
        this.bindDbSetEvents();
        this.pageIndex = 0;
        this.offset = 0;
        this.searchField = this.dynamicService.setSearchField(this.searchField);
        try {
          await this.dynamicService.load(0, this.pageSize);
        }
        catch {
          // load failures are reported through the global error toast
        }
        this.refreshViewState();
        this.messageService.add({
          severity: 'success',
          summary: 'Schema updated',
          detail: `${this.fields.length} fields; the client metadata was reloaded.`
        });
      }
      catch (err) {
        this.schemaError = getErrorText(err);
      }
      finally {
        this.schemaBusy = false;
        this.cdr.markForCheck();
      }
    };
    if (this.hasChanges) {
      this.confirmService.confirm({
        message: 'Applying schema changes discards unsaved changes. Continue?',
        header: 'Unsaved changes',
        icon: 'pi pi-exclamation-triangle',
        accept: () => { void run(); }
      });
    }
    else {
      void run();
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasChanges) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}

import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges
} from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { Subscription } from 'rxjs';
import { IErrors, IFieldInfo, Utils } from 'jriapp-lib';
import {
  DynamicRecord,
  DynamicService,
  getEditableFields,
  parseDynamicInput,
  toControlValue
} from '../../../../services/dynamic.service';

export type DynamicRecordDialogMode = 'create' | 'edit';

interface FieldErrorMap {
  [field: string]: string[];
}

@Component({
  standalone: false,
  selector: 'app-dynamic-record-dialog',
  templateUrl: './dynamic-record-dialog.component.html',
  styleUrls: ['./dynamic-record-dialog.component.scss']
})
export class DynamicRecordDialogComponent implements OnInit, OnChanges, OnDestroy {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();

  @Input() item: DynamicRecord | null = null;
  @Input() mode: DynamicRecordDialogMode = 'edit';
  @Input() fields: IFieldInfo[] = [];

  @Output() saved = new EventEmitter<DynamicRecord>();
  @Output() cancelled = new EventEmitter<void>();
  @Output() deleteRequested = new EventEmitter<DynamicRecord>();

  readonly form: UntypedFormGroup;
  editableFields: IFieldInfo[] = [];
  errors: FieldErrorMap = {};
  itemError = '';
  isRefreshing = false;

  private uniqueID = '';
  private handled = false;
  private isDestroyed = false;
  private controlSubs: Subscription[] = [];

  constructor(
    private readonly fb: UntypedFormBuilder,
    private readonly dynamicService: DynamicService,
    private readonly cdr: ChangeDetectorRef,
    private readonly el: ElementRef
  ) {
    this.form = this.fb.group({});
  }

  ngOnInit(): void {
    this.uniqueID = Utils.core.getNewID('dynamic-record-editor');
    this.bindErrors();
  }

  private bindErrors(): void {
    try {
      this.dynamicService.dbSet.addOnErrorsChanged(args => {
        if (this.visible && args.item === this.item) {
          this.readErrors();
          this.cdr.markForCheck();
        }
      }, this.uniqueID);
    }
    catch {
      // service may not be initialized in isolated tests
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      this.handled = false;
      this.setupForm();
      this.readErrors();
    }
    else if (this.visible && (changes['item'] || changes['fields'])) {
      this.setupForm();
      this.readErrors();
    }
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    this.clearControlSubs();
    try {
      this.dynamicService.dbSet.objEvents.offNS(this.uniqueID);
    }
    catch {
      // service may not have been initialized when the view is torn down early
    }
  }

  get dialogTitle(): string {
    return this.mode === 'create' ? 'New record' : 'Edit record';
  }

  get recordId(): number | string | null {
    const item = this.item;
    if (!item) {
      return null;
    }
    const value = item['Id'];
    return value === null || value === undefined ? null : value;
  }

  get modifiedDate(): Date | null {
    const item = this.item;
    const value = item ? item['ModifiedDate'] : null;
    return value instanceof Date ? value : null;
  }

  get statusLabel(): string {
    const status = this.item?._aspect.status;
    switch (status) {
      case 'Added': return 'New';
      case 'Updated': return 'Edited';
      case 'Deleted': return 'Deleted';
      default: return '';
    }
  }

  get statusSeverity(): 'success' | 'info' | 'danger' | 'secondary' | undefined {
    switch (this.item?._aspect.status) {
      case 'Added': return 'success';
      case 'Updated': return 'info';
      case 'Deleted': return 'danger';
      default: return 'secondary';
    }
  }

  get hasErrors(): boolean {
    return Object.keys(this.errors).length > 0 || !!this.itemError;
  }

  get canDelete(): boolean {
    const item = this.item;
    return this.mode === 'edit' && !!item && !item._aspect.isNew && !item._aspect.isDeleted;
  }

  get canRefresh(): boolean {
    const item = this.item;
    return this.mode === 'edit' && !!item && !item._aspect.isNew && !item._aspect.isDeleted;
  }

  fieldErrors(field: string): string[] {
    return this.errors[field] ?? [];
  }

  isRequired(field: IFieldInfo): boolean {
    return !field.isNullable;
  }

  onDialogVisibleChange(value: boolean): void {
    if (!value) {
      this.visibleChange.emit(false);
    }
  }

  private clearControlSubs(): void {
    for (const sub of this.controlSubs) {
      sub.unsubscribe();
    }
    this.controlSubs = [];
  }

  private setupForm(): void {
    this.clearControlSubs();
    const names = Object.keys(this.form.controls);
    for (const name of names) {
      this.form.removeControl(name, { emitEvent: false });
    }
    this.editableFields = getEditableFields(this.fields);
    for (const field of this.editableFields) {
      const control = this.fb.control(toControlValue(this.item ? this.item[field.fieldName] : null, field.dataType));
      this.form.addControl(field.fieldName, control);
      this.controlSubs.push(control.valueChanges.subscribe(value => {
        this.onControlChange(field, value);
      }));
    }
  }

  private onControlChange(field: IFieldInfo, rawValue: any): void {
    const item = this.item;
    if (!item) {
      return;
    }
    const value = parseDynamicInput(rawValue, field.dataType);
    try {
      item[field.fieldName] = value;
    }
    catch {
      // ValidationError is recorded in dbSet.errors; readErrors below surfaces it.
    }
    this.readErrors();
    if (!this.isDestroyed) {
      this.cdr.markForCheck();
    }
  }

  private syncFormFromItem(): void {
    const item = this.item;
    if (!item) {
      return;
    }
    for (const field of this.editableFields) {
      const control = this.form.get(field.fieldName);
      if (control) {
        control.setValue(toControlValue(item[field.fieldName], field.dataType), { emitEvent: false });
      }
    }
  }

  save(): void {
    const item = this.item;
    if (!item || this.handled) {
      return;
    }
    let ok = false;
    try {
      ok = item._aspect.endEdit();
    }
    catch {
      ok = false;
    }
    if (!ok) {
      this.readErrors();
      this.cdr.detectChanges();
      this.focusFirstInvalid();
      return;
    }
    this.handled = true;
    this.errors = {};
    this.itemError = '';
    this.saved.emit(item);
    this.visibleChange.emit(false);
    this.cdr.markForCheck();
  }

  cancel(): void {
    this.revert();
    this.visibleChange.emit(false);
  }

  requestDelete(): void {
    const item = this.item;
    if (!item || !this.canDelete || this.handled) {
      return;
    }
    this.deleteRequested.emit(item);
  }

  async refresh(): Promise<void> {
    const item = this.item;
    if (!item || !this.canRefresh || this.isRefreshing) {
      return;
    }
    this.isRefreshing = true;
    if (!this.isDestroyed) {
      this.cdr.markForCheck();
    }
    try {
      await this.dynamicService.refreshItem(item);
      if (this.isDestroyed) {
        return;
      }
      this.dynamicService.dbSet.errors.removeAllErrors(item as any);
      this.errors = {};
      this.itemError = '';
      this.syncFormFromItem();
      this.readErrors();
      this.cdr.detectChanges();
    }
    catch {
      // the service reports refresh failures through the global error toast
    }
    finally {
      this.isRefreshing = false;
      if (!this.isDestroyed) {
        this.cdr.markForCheck();
      }
    }
  }

  onHide(): void {
    if (this.handled) {
      this.handled = false;
      return;
    }
    this.revert();
  }

  private revert(): void {
    if (this.handled) {
      return;
    }
    this.handled = true;
    const item = this.item;
    if (item) {
      if (item._aspect.isEditing) {
        item._aspect.cancelEdit();
      }
      if (this.mode === 'create' && !item._aspect.isDetached && item._aspect.isNew) {
        item._aspect.deleteItem();
      }
    }
    this.errors = {};
    this.itemError = '';
    this.cancelled.emit();
  }

  private readErrors(): void {
    const item = this.item;
    const map: FieldErrorMap = {};
    let itemErr = '';
    if (item) {
      try {
        const errs = this.dynamicService.dbSet.errors.getErrors(item as any) as IErrors | undefined;
        if (errs) {
          for (const key of Object.keys(errs)) {
            const messages = (errs[key] || []) as string[];
            if (!messages.length) {
              continue;
            }
            if (key === '*' || key === '') {
              itemErr = messages.join(' ');
            }
            else {
              map[key] = [...messages];
            }
          }
        }
      }
      catch {
        // no error map available
      }
    }
    this.errors = map;
    this.itemError = itemErr;
  }

  private focusFirstInvalid(): void {
    setTimeout(() => {
      const target = this.el.nativeElement.querySelector('.p-invalid') as HTMLElement | null;
      if (target) {
        target.focus();
      }
    });
  }
}

import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { IFieldInfo } from 'jriapp-lib';
import {
  DYNAMIC_DATA_TYPES,
  DynamicFieldDef,
  isSystemField,
  validateFieldDef
} from '../../../../services/dynamic.service';

@Component({
  standalone: false,
  selector: 'app-dynamic-schema-dialog',
  templateUrl: './dynamic-schema-dialog.component.html',
  styleUrls: ['./dynamic-schema-dialog.component.scss']
})
export class DynamicSchemaDialogComponent implements OnChanges {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();

  @Input() fields: IFieldInfo[] = [];
  @Input() busy = false;
  @Input() errorMessage = '';

  @Output() addField = new EventEmitter<DynamicFieldDef>();
  @Output() removeField = new EventEmitter<string>();
  @Output() resetSchema = new EventEmitter<void>();

  readonly dataTypes = DYNAMIC_DATA_TYPES;
  readonly form: UntypedFormGroup;
  addErrors: string[] = [];

  constructor(private readonly fb: UntypedFormBuilder) {
    this.form = this.fb.group({
      name: [''],
      dataType: ['String'],
      isNullable: [true],
      maxLength: [100],
      range: [''],
      regex: ['']
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      this.addErrors = [];
    }
    if (changes['busy']) {
      if (this.busy) {
        this.form.disable({ emitEvent: false });
      }
      else {
        this.form.enable({ emitEvent: false });
      }
    }
  }

  isSystemField(field: IFieldInfo): boolean {
    return isSystemField(field);
  }

  fieldFlags(field: IFieldInfo): string {
    const flags: string[] = [field.isNullable ? 'nullable' : 'required'];
    if (field.maxLength > 0) {
      flags.push(`max ${field.maxLength}`);
    }
    if (field.range) {
      flags.push(`range ${field.range}`);
    }
    if (field.regex) {
      flags.push(`pattern ${field.regex}`);
    }
    return flags.join(' - ');
  }

  onDialogVisibleChange(value: boolean): void {
    if (!value) {
      this.visibleChange.emit(false);
    }
  }

  onAdd(): void {
    if (this.busy) {
      return;
    }
    const raw = this.form.getRawValue() as {
      name: string;
      dataType: string;
      isNullable: boolean;
      maxLength: number | string | null;
      range: string;
      regex: string;
    };
    const name = String(raw.name ?? '').trim();
    const dataType = String(raw.dataType ?? 'String');
    const isNullable = !!raw.isNullable;
    const rawMax = raw.maxLength;
    const maxLength = rawMax === '' || rawMax === null || rawMax === undefined ? null : Number(rawMax);
    const range = String(raw.range ?? '').trim();
    const regex = String(raw.regex ?? '').trim();

    const errors = validateFieldDef({ name, dataType, isNullable, maxLength, range, regex }, this.fields);
    if (errors.length) {
      this.addErrors = errors;
      return;
    }
    this.addErrors = [];
    this.addField.emit({
      Name: name,
      DataType: dataType,
      IsNullable: isNullable,
      MaxLength: dataType === 'String' && maxLength !== null && maxLength > 0 ? maxLength : -1,
      Range: range,
      Regex: regex
    });
    this.form.patchValue({ name: '', range: '', regex: '' }, { emitEvent: false });
  }

  onRemove(field: IFieldInfo): void {
    if (this.busy || this.isSystemField(field)) {
      return;
    }
    this.removeField.emit(field.fieldName);
  }

  onReset(): void {
    if (this.busy) {
      return;
    }
    this.resetSchema.emit();
  }

  close(): void {
    this.visibleChange.emit(false);
  }
}

import { ChangeDetectorRef, ElementRef, SimpleChange } from '@angular/core';
import { UntypedFormBuilder } from '@angular/forms';
import { fakeAsync, tick } from '@angular/core/testing';
import { CustomerEditorDialogComponent } from './customer-editor-dialog.component';
import { CustomerService } from '../../../../services/customer.service';

function makeItem(overrides: any = {}) {
  const aspect: any = {
    status: 'None',
    isEditing: true,
    isNew: false,
    isDeleted: false,
    isDetached: false,
    endEdit: jasmine.createSpy('endEdit').and.returnValue(true),
    cancelEdit: jasmine.createSpy('cancelEdit').and.returnValue(true),
    deleteItem: jasmine.createSpy('deleteItem').and.returnValue(true)
  };
  const name = {
    FirstName: 'Ada',
    MiddleName: 'M.',
    LastName: 'Lovelace',
    get Name() { return [this.FirstName, this.MiddleName, this.LastName].filter(Boolean).join(' '); },
    Contact: {
      EmailAddress: 'ada@example.com',
      Phone: '555-0100'
    }
  };
  const item: any = {
    _aspect: aspect,
    CustomerId: 7,
    ModifiedDate: new Date(2026, 0, 1),
    NameStyle: false,
    CompanyName: 'Analytical Engines',
    CustomerName: name
  };
  Object.keys(overrides).forEach(key => {
    if (key === 'aspect') {
      Object.assign(aspect, overrides[key]);
    }
    else if (key === 'CustomerName') {
      Object.assign(name, overrides[key]);
    }
    else {
      item[key] = overrides[key];
    }
  });
  return item;
}

function createComponent(errors: { [field: string]: string[] } | undefined) {
  const customerStub = {
    dbSet: {
      errors: {
        getErrors: () => errors,
        removeAllErrors: jasmine.createSpy('removeAllErrors')
      },
      addOnErrorsChanged: () => undefined,
      objEvents: { offNS: () => undefined }
    }
  };
  const cdr = {
    markForCheck: () => undefined,
    detectChanges: () => undefined
  } as unknown as ChangeDetectorRef;
  const el = { nativeElement: { querySelector: () => null } } as unknown as ElementRef;
  const component = new CustomerEditorDialogComponent(
    new UntypedFormBuilder(),
    customerStub as unknown as CustomerService,
    cdr,
    el
  );
  component.ngOnInit();
  return component;
}

describe('CustomerEditorDialogComponent', () => {
  it('keeps the dialog open and exposes nested field errors when endEdit fails', fakeAsync(() => {
    const item = makeItem({ aspect: { endEdit: jasmine.createSpy('endEdit').and.returnValue(false) } });
    const component = createComponent({
      'CustomerName.FirstName': ['Field must not be empty'],
      'CustomerName.Contact.Phone': ['Phone number must not start with 000!'],
      '*': ['Item is invalid']
    });
    const saved = jasmine.createSpy('saved');
    const visible = jasmine.createSpy('visible');
    component.saved.subscribe(saved);
    component.visibleChange.subscribe(visible);
    component.item = item;
    component.mode = 'edit';
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });

    component.save();
    tick();

    expect(item._aspect.endEdit).toHaveBeenCalled();
    expect(component.fieldErrors('CustomerName.FirstName')).toEqual(['Field must not be empty']);
    expect(component.fieldErrors('CustomerName.Contact.Phone')).toEqual(['Phone number must not start with 000!']);
    expect(component.itemError).toBe('Item is invalid');
    expect(component.hasErrors).toBeTrue();
    expect(saved).not.toHaveBeenCalled();
    expect(visible).not.toHaveBeenCalled();
    component.ngOnDestroy();
  }));

  it('maps the legacy CustomerContact.Phone error path to the nested metadata path', () => {
    const item = makeItem();
    const component = createComponent({ 'CustomerContact.Phone': ['Phone number must not start with 000!'] });
    component.item = item;
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });

    expect(component.fieldErrors('CustomerName.Contact.Phone')).toEqual(['Phone number must not start with 000!']);
    component.ngOnDestroy();
  });

  it('emits saved and requests close after a successful endEdit', () => {
    const item = makeItem();
    const component = createComponent(undefined);
    const saved = jasmine.createSpy('saved');
    const visible = jasmine.createSpy('visible');
    component.saved.subscribe(saved);
    component.visibleChange.subscribe(visible);
    component.item = item;
    component.mode = 'edit';
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });

    component.save();

    expect(saved).toHaveBeenCalledWith(item);
    expect(visible).toHaveBeenCalledWith(false);
    component.ngOnDestroy();
  });

  it('reverts the edit and removes a new item on cancel', () => {
    const item = makeItem({ aspect: { isNew: true } });
    const component = createComponent(undefined);
    const cancelled = jasmine.createSpy('cancelled');
    const visible = jasmine.createSpy('visible');
    component.cancelled.subscribe(cancelled);
    component.visibleChange.subscribe(visible);
    component.item = item;
    component.mode = 'create';
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });

    component.cancel();

    expect(item._aspect.cancelEdit).toHaveBeenCalled();
    expect(item._aspect.deleteItem).toHaveBeenCalled();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(visible).toHaveBeenCalledWith(false);
    component.ngOnDestroy();
  });

  it('refreshes the current persisted customer and syncs the nested form values', async () => {
    const item = makeItem();
    item._aspect.refresh = jasmine.createSpy('refresh').and.callFake(() => {
      item.CustomerName.FirstName = 'Grace';
      item.CustomerName.Contact.Phone = '555-0199';
      item.CompanyName = 'Refreshed Co';
      return Promise.resolve(item);
    });
    const component = createComponent(undefined);
    component.item = item;
    component.mode = 'edit';
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });

    expect(component.canRefresh).toBeTrue();
    await component.refresh();

    expect(item._aspect.refresh).toHaveBeenCalled();
    expect(component.customerForm.get('FirstName')?.value).toBe('Grace');
    expect(component.customerForm.get('Phone')?.value).toBe('555-0199');
    expect(component.customerForm.get('CompanyName')?.value).toBe('Refreshed Co');
    expect(component.isRefreshing).toBeFalse();

    component.mode = 'create';
    component.item = makeItem({ aspect: { isNew: true } });
    expect(component.canRefresh).toBeFalse();
    component.ngOnDestroy();
  });

  it('offers delete only for persisted customers and emits a delete request', () => {
    const item = makeItem();
    const component = createComponent(undefined);
    const requested = jasmine.createSpy('deleteRequested');
    component.deleteRequested.subscribe(requested);
    component.item = item;
    component.mode = 'edit';
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });

    expect(component.canDelete).toBeTrue();
    component.requestDelete();
    expect(requested).toHaveBeenCalledWith(item);

    component.mode = 'create';
    component.item = makeItem({ aspect: { isNew: true } });
    expect(component.canDelete).toBeFalse();
    component.requestDelete();
    expect(requested).toHaveBeenCalledTimes(1);
    component.ngOnDestroy();
  });

  it('does not delete a persisted item on cancel', () => {
    const item = makeItem();
    const component = createComponent(undefined);
    component.item = item;
    component.mode = 'edit';
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });

    component.cancel();

    expect(item._aspect.cancelEdit).toHaveBeenCalled();
    expect(item._aspect.deleteItem).not.toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('exposes the computed complex name, preview JSON and status labels', () => {
    const component = createComponent({ 'CustomerName.LastName': ['Required'] });
    component.item = makeItem();
    component.visible = true;
    component.ngOnChanges({ visible: new SimpleChange(false, true, false) });

    expect(component.computedName).toBe('Ada M. Lovelace');
    expect(component.complexPropertyJson).toContain('"FirstName": "Ada"');
    expect(component.complexPropertyJson).toContain('"Phone": "555-0100"');
    expect(component.complexPropertyJson).toContain('CustomerName.LastName');

    component.item = makeItem({ aspect: { status: 'Added' } });
    expect(component.statusLabel).toBe('New');
    expect(component.statusSeverity).toBe('success');

    component.item = makeItem({ aspect: { status: 'Updated' } });
    expect(component.statusLabel).toBe('Edited');
    expect(component.statusSeverity).toBe('info');

    component.item = makeItem({ aspect: { status: 'Deleted' } });
    expect(component.statusLabel).toBe('Deleted');
    expect(component.statusSeverity).toBe('danger');

    component.item = makeItem({ aspect: { status: 'None' } });
    expect(component.statusLabel).toBe('');
    component.ngOnDestroy();
  });
});

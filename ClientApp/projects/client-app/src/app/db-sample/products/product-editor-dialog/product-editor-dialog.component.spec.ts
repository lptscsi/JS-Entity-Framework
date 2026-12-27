import { ChangeDetectorRef, ElementRef, SimpleChange } from '@angular/core';
import { UntypedFormBuilder } from '@angular/forms';
import { fakeAsync, tick } from '@angular/core/testing';
import { ProductEditorDialogComponent } from './product-editor-dialog.component';
import { AdwService } from '../../../../services/adw.service';
import { dateConverter } from '../../../../logic/converter';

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
  const item: any = {
    _aspect: aspect,
    ProductId: 42,
    ModifiedDate: new Date(2026, 0, 1),
    Name: 'Widget'
  };
  Object.keys(overrides).forEach(key => {
    if (key === 'aspect') {
      Object.assign(aspect, overrides[key]);
    } else {
      item[key] = overrides[key];
    }
  });
  return item;
}

function createComponent(errors: { [field: string]: string[] } | undefined) {
  const adwStub = {
    dbSet: {
      errors: {
        getErrors: () => errors,
        removeAllErrors: jasmine.createSpy('removeAllErrors')
      },
      addOnErrorsChanged: () => undefined,
      objEvents: { offNS: () => undefined }
    }
  };
  const cdr = { markForCheck: () => undefined, detectChanges: () => undefined } as unknown as ChangeDetectorRef;
  const el = { nativeElement: { querySelector: () => null } } as unknown as ElementRef;
  const component = new ProductEditorDialogComponent(
    new UntypedFormBuilder(),
    adwStub as unknown as AdwService,
    cdr,
    el
  );
  component.ngOnInit();
  return component;
}

describe('ProductEditorDialogComponent', () => {
  afterEach(() => {
    // no shared state between tests
  });

  it('keeps the dialog open and exposes field errors when endEdit fails', fakeAsync(() => {
    const item = makeItem({ aspect: { endEdit: jasmine.createSpy('endEdit').and.returnValue(false) } });
    const component = createComponent({ Name: ['Field must not be empty'], '*': ['Item is invalid'] });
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
    expect(component.fieldErrors('Name')).toEqual(['Field must not be empty']);
    expect(component.itemError).toBe('Item is invalid');
    expect(component.hasErrors).toBeTrue();
    expect(saved).not.toHaveBeenCalled();
    expect(visible).not.toHaveBeenCalled();
    component.ngOnDestroy();
  }));

  it('refreshes the current persisted product and keeps converted form values', async () => {
    // The app test target does not load the Day.js UMD scripts, so isolate date formatting here.
    spyOn(dateConverter, 'convertToTarget').and.callFake((val: any) => val ? '2001-01-16' : '');
    const item = makeItem({
      Name: 'Old name',
      ProductNumber: 'TW-1',
      ListPrice: 10,
      StandardCost: 5,
      ProductCategoryId: 1,
      ProductModelId: 2
    });
    item._aspect.refresh = jasmine.createSpy('refresh').and.callFake(() => {
      item.Name = 'Refreshed name';
      item.ListPrice = 1081;
      item.StandardCost = 59.47;
      item.SellStartDate = new Date(2001, 0, 16);
      item.SellEndDate = null;
      item.Weight = 3.5;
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
    expect(component.productForm.get('Name')?.value).toBe('Refreshed name');
    expect(component.productForm.get('ListPrice')?.value).toBe('1 081.00');
    expect(component.productForm.get('StandardCost')?.value).toBe('59.47');
    expect(component.productForm.get('SellStartDate')?.value).toBe('2001-01-16');
    expect(component.productForm.get('SellEndDate')?.value).toBe('');
    expect(component.productForm.get('Weight')?.value).toBe('3.50');
    expect(component.isRefreshing).toBeFalse();

    component.mode = 'create';
    component.item = makeItem({ aspect: { isNew: true } });
    expect(component.canRefresh).toBeFalse();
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

  it('maps item statuses to labels and severities', () => {
    const component = createComponent(undefined);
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

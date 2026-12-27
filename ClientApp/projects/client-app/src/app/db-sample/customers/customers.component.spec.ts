import { ChangeDetectorRef } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { fakeAsync, flush, tick } from '@angular/core/testing';
import { CustomersComponent } from './customers.component';
import { CustomerService } from '../../../services/customer.service';

function makeCustomer(name: string, overrides: any = {}) {
  const parts = name.split(' ');
  const first = parts[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  const aspect: any = {
    status: 'None',
    isEditing: false,
    isNew: false,
    isDeleted: false,
    isDetached: false,
    beginEdit: jasmine.createSpy('beginEdit').and.returnValue(true),
    cancelEdit: jasmine.createSpy('cancelEdit').and.returnValue(true),
    deleteItem: jasmine.createSpy('deleteItem').and.returnValue(true)
  };
  const customer: any = {
    _aspect: aspect,
    CustomerId: 1,
    CompanyName: 'Company',
    AddressCount: 1,
    NameStyle: false,
    ModifiedDate: new Date(2026, 0, 1),
    CustomerName: {
      FirstName: first,
      MiddleName: '',
      LastName: last,
      get Name() { return `${this.FirstName} ${this.LastName}`.trim(); },
      Contact: {
        EmailAddress: 'a@example.com',
        Phone: '555-0100'
      }
    }
  };
  Object.keys(overrides).forEach(key => {
    if (key === 'aspect') {
      Object.assign(aspect, overrides[key]);
    }
    else {
      customer[key] = overrides[key];
    }
  });
  return customer;
}

function createComponent(hasChanges = false) {
  const changeCount$ = new BehaviorSubject<number>(hasChanges ? 1 : 0);
  const isSubmitting$ = new BehaviorSubject<boolean>(false);
  const isBusy$ = new BehaviorSubject<boolean>(false);
  const customersCount$ = new BehaviorSubject<number>(440);
  const salesOrdersLoading$ = new BehaviorSubject<boolean>(false);
  const salesOrdersCount$ = new BehaviorSubject<number>(0);
  const load = jasmine.createSpy('load').and.returnValue(Promise.resolve({ items: [] }));
  const newCustomer = jasmine.createSpy('newCustomer').and.callFake(() => makeCustomer('New Customer'));
  const deleteCustomer = jasmine.createSpy('deleteCustomer').and.returnValue(true);
  const submit = jasmine.createSpy('submit').and.returnValue(Promise.resolve());
  const reject = jasmine.createSpy('reject');
  const sortChanged = jasmine.createSpy('sortChanged').and.returnValue(Promise.resolve({ items: [] }));
  const refreshCurrentPage = jasmine.createSpy('refreshCurrentPage').and.returnValue(Promise.resolve({ items: [] }));
  const loadSalesOrdersForCustomer = jasmine.createSpy('loadSalesOrdersForCustomer').and.returnValue(Promise.resolve(null));
  const getSalesOrderDetailsView = jasmine.createSpy('getSalesOrderDetailsView').and.returnValue(null);
  const loadSalesOrderDetails = jasmine.createSpy('loadSalesOrderDetails').and.returnValue(Promise.resolve(null));
  const clearSalesOrderDetails = jasmine.createSpy('clearSalesOrderDetails');
  const dbSet: any = {
    errors: {
      getErrors: (item: any) => item._errors,
      getItemsWithErrors: () => []
    },
    objEvents: { offNS: () => undefined },
    addOnErrorsChanged: () => undefined,
    addOnStatusChanged: () => undefined,
    addOnCollChanged: () => undefined,
    addOnLoaded: () => undefined,
    getItemByKey: (key: string) => undefined
  };
  const makeView = () => ({
    items: [],
    count: 0,
    errors: dbSet.errors,
    objEvents: dbSet.objEvents,
    addOnErrorsChanged: () => undefined,
    addOnStatusChanged: () => undefined,
    addOnCollChanged: () => undefined,
    addOnLoaded: () => undefined,
    addOnViewRefreshed: () => undefined,
    refreshSync: () => undefined
  });
  const customersView = makeView();
  const salesOrdersView = makeView();
  const stub: any = {
    initPromise: Promise.resolve(),
    dbSet,
    customersView,
    salesOrdersView,
    changeCount$: changeCount$.asObservable(),
    isSubmitting$: isSubmitting$.asObservable(),
    isBusy$: isBusy$.asObservable(),
    customersCount$: customersCount$.asObservable(),
    salesOrdersLoading$: salesOrdersLoading$.asObservable(),
    salesOrdersCount$: salesOrdersCount$.asObservable(),
    load,
    sortChanged,
    refreshCurrentPage,
    loadSalesOrdersForCustomer,
    getSalesOrderDetailsView,
    loadSalesOrderDetails,
    clearSalesOrderDetails,
    newCustomer,
    deleteCustomer,
    submit,
    reject,
    searchTerm: '',
    isHasChanges: hasChanges,
    setSearch(term: string) {
      this.searchTerm = (term ?? '').trim();
    },
    setSearchField(field: string) {
      return field;
    }
  };
  const confirmService: any = {
    confirm: jasmine.createSpy('confirm').and.callFake((options: any) => {
      confirmService.lastConfirm = options;
    })
  };
  const messageService: any = {
    add: jasmine.createSpy('add')
  };
  const cdr = {
    markForCheck: () => undefined,
    detectChanges: () => undefined
  } as unknown as ChangeDetectorRef;
  const ngZone = {
    run: (fn: () => any) => fn(),
    runOutsideAngular: (fn: () => any) => fn()
  } as any;
  const component = new CustomersComponent(
    stub as CustomerService,
    confirmService,
    messageService,
    cdr,
    ngZone
  );
  return {
    component, stub, confirmService, messageService, changeCount$, isSubmitting$,
    salesOrdersLoading$, salesOrdersCount$, customersView, salesOrdersView, dbSet
  };
}

describe('CustomersComponent', () => {
  it('loads the first page on init and maps complex property display names', async () => {
    const { component, stub } = createComponent();
    await component.ngOnInit();

    expect(stub.load).toHaveBeenCalledWith(0, 50);
    expect(component.customersCount).toBe(440);
    expect(component.displayName(makeCustomer('Ada Lovelace'))).toBe('Ada Lovelace');

    const saved = component.displayName(makeCustomer('Ada Lovelace')) ? makeCustomer('Ada Lovelace') : null;
    expect(saved?.CustomerName.Name).toBe('Ada Lovelace');
    component.ngOnDestroy();
  });

  it('opens create and edit dialogs from the workspace', async () => {
    const { component, stub } = createComponent();
    await component.ngOnInit();

    component.onNewCustomer();
    expect(stub.newCustomer).toHaveBeenCalled();
    expect(component.dialogVisible).toBeTrue();
    expect(component.dialogMode).toBe('create');

    const existing = makeCustomer('Grace Hopper');
    component.onEditCustomer(existing);
    expect(existing._aspect.beginEdit).toHaveBeenCalled();
    expect(component.editItem).toBe(existing);
    expect(component.dialogMode).toBe('edit');
    component.ngOnDestroy();
  });

  it('asks confirmation before deleting and submits/rejects changes', async () => {
    const { component, stub, confirmService, messageService } = createComponent(true);
    await component.ngOnInit();
    const customer = makeCustomer('Grace Hopper');

    component.onDeleteCustomer(customer);
    expect(confirmService.confirm).toHaveBeenCalled();
    confirmService.lastConfirm.accept();
    expect(stub.deleteCustomer).toHaveBeenCalledWith(customer);

    component.onSubmit();
    confirmService.lastConfirm.accept();
    expect(stub.submit).toHaveBeenCalled();

    component.dialogVisible = true;
    component.onReject();
    confirmService.lastConfirm.accept();
    expect(stub.reject).toHaveBeenCalled();
    expect(component.dialogVisible).toBeFalse();
    expect(messageService.add).toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('deletes the customer from the editor dialog confirmation and closes the dialog', async () => {
    const { component, stub, confirmService, messageService } = createComponent();
    await component.ngOnInit();
    const customer = makeCustomer('Grace Hopper', { aspect: { isEditing: true } });
    component.dialogVisible = true;
    component.editItem = customer;

    component.onDialogDelete(customer);
    expect(confirmService.confirm).toHaveBeenCalled();
    confirmService.lastConfirm.accept();

    expect(component.dialogVisible).toBeFalse();
    expect(customer._aspect.cancelEdit).toHaveBeenCalled();
    expect(stub.deleteCustomer).toHaveBeenCalledWith(customer);
    expect(messageService.add).toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('debounces search and lets clear apply immediately without a duplicate reload', fakeAsync(() => {
    const { component, stub } = createComponent();
    void component.ngOnInit();
    flush();
    stub.load.calls.reset();

    component.onSearchChange('Ada');
    tick(300);
    expect(stub.searchTerm).toBe('Ada');
    expect(stub.load).toHaveBeenCalledWith(0, 50);
    stub.load.calls.reset();

    component.clearSearch();
    expect(stub.searchTerm).toBe('');
    expect(stub.load).toHaveBeenCalledTimes(1);
    tick(300);
    expect(stub.load).toHaveBeenCalledTimes(1);
    component.ngOnDestroy();
    flush();
  }));

  it('confirms before changing page with pending changes and restores on dismissal', async () => {
    const { component, stub, confirmService, changeCount$ } = createComponent(true);
    await component.ngOnInit();
    stub.load.calls.reset();

    component.onPageChange({ first: 50, rows: 50, page: 1 } as any);
    expect(confirmService.confirm).toHaveBeenCalled();
    confirmService.lastConfirm.reject();
    expect(stub.load).not.toHaveBeenCalled();

    component.onPageChange({ first: 50, rows: 50, page: 1 } as any);
    confirmService.lastConfirm.accept();
    expect(stub.reject).toHaveBeenCalled();
    expect(stub.load).toHaveBeenCalledWith(1, 50);
    changeCount$.next(0);
    component.ngOnDestroy();
  });

  it('maps customer status labels/severities and row error text', () => {
    const { component } = createComponent();
    const added = makeCustomer('New Person', { aspect: { status: 'Added' } });
    const updated = makeCustomer('Edit Person', { aspect: { status: 'Updated' } });
    const deleted = makeCustomer('Gone Person', { aspect: { status: 'Deleted' } });
    expect(component.statusLabel(added)).toBe('New');
    expect(component.statusSeverity(added)).toBe('success');
    expect(component.statusLabel(updated)).toBe('Edited');
    expect(component.statusSeverity(updated)).toBe('info');
    expect(component.statusLabel(deleted)).toBe('Deleted');
    expect(component.statusSeverity(deleted)).toBe('danger');

    const errCustomer = makeCustomer('Err Person', {
      _errors: {
        'CustomerName.Contact.Phone': ['Phone number must not start with 000!'],
        '*': ['Item invalid']
      }
    });
    expect(component.hasRowErrors(errCustomer)).toBeTrue();
    expect(component.rowErrorText(errCustomer)).toContain('CustomerName.Contact.Phone');
    expect(component.rowErrorText(errCustomer)).toContain('Item invalid');
    component.ngOnDestroy();
  });

  it('loads sales orders on row selection and clears them on unselect', async () => {
    const { component, stub } = createComponent();
    await component.ngOnInit();
    const customer = makeCustomer('Ada Lovelace', { CustomerId: 466 });

    component.onCustomerSelected(customer);
    expect(component.selectedCustomer).toBe(customer);
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(customer);

    stub.loadSalesOrdersForCustomer.calls.reset();
    component.onCustomerUnselected();
    expect(component.selectedCustomer).toBeNull();
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(null);
    component.ngOnDestroy();
  });

  it('reloads the selected customer orders on Refresh only while the customer remains in the page', async () => {
    const { component, stub, dbSet } = createComponent();
    await component.ngOnInit();
    const customer = makeCustomer('Ada Lovelace', { CustomerId: 466 });
    component.selectedCustomer = customer;
    dbSet.getItemByKey = (key: string) => (key === customer._key ? customer : undefined);
    stub.refreshCurrentPage.calls.reset();
    stub.loadSalesOrdersForCustomer.calls.reset();

    component.onRefresh();
    await Promise.resolve();
    await Promise.resolve();
    expect(stub.refreshCurrentPage).toHaveBeenCalled();
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(customer);

    dbSet.getItemByKey = () => undefined;
    stub.loadSalesOrdersForCustomer.calls.reset();
    component.onRefresh();
    await Promise.resolve();
    await Promise.resolve();
    expect(component.selectedCustomer).toBeNull();
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(null);
    component.ngOnDestroy();
  });

  it('re-binds the selection to the reloaded entity instance after Refresh', async () => {
    const { component, stub, dbSet } = createComponent();
    await component.ngOnInit();
    const selected = makeCustomer('Ada Lovelace', { CustomerId: 466 });
    selected._key = '466';
    const reloaded = makeCustomer('Ada Lovelace', { CustomerId: 466 });
    reloaded._key = '466';
    component.selectedCustomer = selected;
    dbSet.getItemByKey = (key: string) => (key === '466' ? reloaded : undefined);
    stub.loadSalesOrdersForCustomer.calls.reset();

    component.onRefresh();
    await Promise.resolve();
    await Promise.resolve();
    expect(component.selectedCustomer).toBe(reloaded);
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(reloaded);
    component.ngOnDestroy();
  });

  it('clears sales orders after deleting the selected customer', async () => {
    const { component, stub, confirmService } = createComponent();
    await component.ngOnInit();
    const customer = makeCustomer('Grace Hopper', { CustomerId: 294 });
    component.selectedCustomer = customer;
    stub.loadSalesOrdersForCustomer.calls.reset();

    component.onDeleteCustomer(customer);
    confirmService.lastConfirm.accept();
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(customer);
    component.ngOnDestroy();
  });

  it('tracks sales order loading/count state and empty-state messages', async () => {
    const { component, salesOrdersLoading$, salesOrdersCount$ } = createComponent();
    await component.ngOnInit();
    salesOrdersLoading$.next(true);
    salesOrdersCount$.next(1);
    expect(component.isSalesOrdersLoading).toBeTrue();
    expect(component.salesOrdersCount).toBe(1);
    expect(component.salesOrdersEmptyMessage).toBe('Select a customer to see sales orders.');
    expect(component.selectedCustomerSubtitle).toBe('Select a customer');

    const customer = makeCustomer('Ada Lovelace', { CustomerId: 466 });
    component.selectedCustomer = customer;
    expect(component.salesOrdersEmptyMessage).toBe('No sales orders for this customer.');
    expect(component.selectedCustomerSubtitle).toContain('Ada Lovelace');
    expect(component.selectedCustomerSubtitle).toContain('466');
    expect(component.hasSelectedCustomer).toBeTrue();

    const deleted = makeCustomer('Gone Person', { aspect: { isDeleted: true } });
    component.selectedCustomer = deleted;
    expect(component.hasSelectedCustomer).toBeFalse();
    expect(component.salesOrderStatusLabel(5)).toBe('Shipped');
    expect(component.salesOrderStatusSeverity(4)).toBe('danger');
    component.ngOnDestroy();
  });

  it('selects adjacent rows with ArrowUp/ArrowDown, scrolls them into view and reloads sales orders', async () => {
    const { component, stub } = createComponent();
    await component.ngOnInit();
    const customers = [
      makeCustomer('Ada Lovelace', { CustomerId: 24 }),
      makeCustomer('Grace Hopper', { CustomerId: 25 }),
      makeCustomer('Alan Turing', { CustomerId: 26 })
    ];
    stub.customersView.items = customers;
    component.selectedCustomer = customers[0];
    stub.loadSalesOrdersForCustomer.calls.reset();
    const rows = customers.map(() => ({
      focus: jasmine.createSpy('focus'),
      scrollIntoView: jasmine.createSpy('scrollIntoView')
    }));
    const host: any = { querySelectorAll: () => rows };
    const makeEvent = (key: string, rowIndex: number, extra: any = {}) => {
      const target: any = {
        closest: (selector: string) => {
          if (selector === 'input, textarea, select, [contenteditable="true"]') {
            return extra.inInput ? {} : null;
          }
          if (selector === 'tr.p-datatable-selectable-row') {
            return rows[rowIndex];
          }
          return null;
        }
      };
      return {
        key,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault: jasmine.createSpy('preventDefault'),
        target,
        currentTarget: host
      } as any;
    };

    const down = makeEvent('ArrowDown', 0);
    component.onCustomerGridKeydown(down);
    expect(down.preventDefault).toHaveBeenCalled();
    expect(component.selectedCustomer).toBe(customers[1]);
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(customers[1]);
    expect(rows[1].focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(rows[1].scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });

    stub.loadSalesOrdersForCustomer.calls.reset();
    const up = makeEvent('ArrowUp', 1);
    component.onCustomerGridKeydown(up);
    expect(up.preventDefault).toHaveBeenCalled();
    expect(component.selectedCustomer).toBe(customers[0]);
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(customers[0]);
    expect(rows[0].focus).toHaveBeenCalled();
    expect(rows[0].scrollIntoView).toHaveBeenCalled();

    // Boundary and modifier/input/non-arrow guards
    stub.loadSalesOrdersForCustomer.calls.reset();
    component.selectedCustomer = customers[2];
    const atEnd = makeEvent('ArrowDown', 2);
    component.onCustomerGridKeydown(atEnd);
    expect(component.selectedCustomer).toBe(customers[2]);
    expect(stub.loadSalesOrdersForCustomer).not.toHaveBeenCalled();

    const inInput = makeEvent('ArrowDown', 2, { inInput: true });
    component.onCustomerGridKeydown(inInput);
    expect(inInput.preventDefault).not.toHaveBeenCalled();
    expect(component.selectedCustomer).toBe(customers[2]);

    const otherKey = makeEvent('Enter', 2);
    component.onCustomerGridKeydown(otherKey);
    expect(otherKey.preventDefault).not.toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('defers repeated arrow-key selection until keyup and keeps focus scrolling responsive', async () => {
    const { component, stub } = createComponent();
    await component.ngOnInit();
    const customers = [
      makeCustomer('Ada Lovelace', { CustomerId: 24 }),
      makeCustomer('Grace Hopper', { CustomerId: 25 }),
      makeCustomer('Alan Turing', { CustomerId: 26 })
    ];
    stub.customersView.items = customers;
    component.selectedCustomer = customers[1];
    stub.loadSalesOrdersForCustomer.calls.reset();
    const rows = customers.map(() => ({
      focus: jasmine.createSpy('focus'),
      scrollIntoView: jasmine.createSpy('scrollIntoView')
    }));
    const host: any = { querySelectorAll: () => rows };
    const makeEvent = (key: string, rowIndex: number, repeat = false) => {
      const target: any = {
        closest: (selector: string) => {
          if (selector === 'input, textarea, select, [contenteditable="true"]') {
            return null;
          }
          if (selector === 'tr.p-datatable-selectable-row') {
            return rows[rowIndex];
          }
          return null;
        }
      };
      return {
        key,
        code: key,
        repeat,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        preventDefault: jasmine.createSpy('preventDefault'),
        target,
        currentTarget: host
      } as any;
    };

    const repeatDown = makeEvent('ArrowDown', 1, true);
    component.onCustomerGridKeydown(repeatDown);
    expect(repeatDown.preventDefault).toHaveBeenCalled();
    expect(component.selectedCustomer).toBe(customers[1]);
    expect(stub.loadSalesOrdersForCustomer).not.toHaveBeenCalled();
    expect(rows[2].focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(rows[2].scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });

    component.onCustomerGridKeyup(makeEvent('ArrowDown', 2));
    expect(component.selectedCustomer).toBe(customers[2]);
    expect(stub.loadSalesOrdersForCustomer).toHaveBeenCalledWith(customers[2]);
    component.ngOnDestroy();
  });

  function makeSalesHeader(id: number, overrides: any = {}) {
    return {
      SalesOrderId: id,
      SalesOrderNumber: 'SO' + id,
      OrderDate: new Date(2026, 0, 1),
      DueDate: new Date(2026, 0, 15),
      Status: 5,
      TotalDue: 100,
      _aspect: {
        isDetached: false,
        isDeleted: false,
        isNew: false,
        isEditing: false,
        status: 'None'
      },
      ...overrides
    } as any;
  }

  it('expands and collapses sales order rows and loads their details', async () => {
    const { component, stub } = createComponent();
    await component.ngOnInit();
    const header = makeSalesHeader(71783);
    const header2 = makeSalesHeader(71784);
    let resolveLoad!: (value: any) => void;
    stub.loadSalesOrderDetails.and.returnValue(new Promise(resolve => { resolveLoad = resolve; }));
    const detailsView: any = { items: [] };
    stub.getSalesOrderDetailsView.and.returnValue(detailsView);

    component.onSalesOrderExpand(header);
    expect(component.isSalesOrderExpanded(header)).toBeTrue();
    expect(component.isSalesOrderDetailLoading(header)).toBeTrue();
    expect(stub.loadSalesOrderDetails).toHaveBeenCalledWith(header);
    expect(component.salesOrderDetailsView(header)).toBe(detailsView);

    component.onSalesOrderExpand(header2);
    expect(component.isSalesOrderExpanded(header)).toBeTrue();
    expect(component.isSalesOrderExpanded(header2)).toBeTrue();
    expect(stub.loadSalesOrderDetails).toHaveBeenCalledWith(header2);

    resolveLoad(null);
    await Promise.resolve();
    await Promise.resolve();
    expect(component.isSalesOrderDetailLoading(header)).toBeFalse();
    expect(component.isSalesOrderDetailLoading(header2)).toBeFalse();
    expect(component.salesOrderDetailError(header)).toBe('');

    component.onSalesOrderCollapse(header);
    expect(component.isSalesOrderExpanded(header)).toBeFalse();
    expect(component.isSalesOrderExpanded(header2)).toBeTrue();
    component.ngOnDestroy();
  });

  it('handles detail loading errors and ignores stale results after a customer reset', async () => {
    const { component, stub } = createComponent();
    await component.ngOnInit();
    const header = makeSalesHeader(71783);

    stub.loadSalesOrderDetails.and.returnValue(Promise.reject(new Error('boom')));
    component.onSalesOrderExpand(header);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(component.isSalesOrderDetailLoading(header)).toBeFalse();
    expect(component.salesOrderDetailError(header)).toBe('Could not load order details.');

    let rejectLoad!: (reason?: any) => void;
    stub.loadSalesOrderDetails.and.returnValue(new Promise((_, reject) => { rejectLoad = reject; }));
    stub.loadSalesOrderDetails.calls.reset();
    component.onSalesOrderExpand(header);
    expect(component.salesOrderDetailError(header)).toBe('');
    const customer = makeCustomer('Ada Lovelace', { CustomerId: 466 });
    component.onCustomerSelected(customer);
    rejectLoad(new Error('stale'));
    await Promise.resolve();
    await Promise.resolve();
    expect(component.salesOrderDetailError(header)).toBe('');
    expect(component.isSalesOrderExpanded(header)).toBeFalse();
    expect(component.isSalesOrderDetailLoading(header)).toBeFalse();
    expect(stub.clearSalesOrderDetails).toHaveBeenCalled();
    component.ngOnDestroy();
  });

  it('resets expanded sales-order detail state on customer selection, unselect and refresh', async () => {
    const { component, stub } = createComponent();
    await component.ngOnInit();
    const header = makeSalesHeader(71783);
    stub.loadSalesOrderDetails.and.returnValue(Promise.resolve(null));

    component.onSalesOrderExpand(header);
    await Promise.resolve();
    await Promise.resolve();
    expect(component.isSalesOrderExpanded(header)).toBeTrue();
    stub.clearSalesOrderDetails.calls.reset();

    component.onCustomerUnselected();
    expect(component.isSalesOrderExpanded(header)).toBeFalse();
    expect(component.isSalesOrderDetailLoading(header)).toBeFalse();
    expect(stub.clearSalesOrderDetails).toHaveBeenCalled();

    component.onSalesOrderExpand(header);
    await Promise.resolve();
    await Promise.resolve();
    stub.clearSalesOrderDetails.calls.reset();
    component.onCustomerSelected(makeCustomer('Ada Lovelace', { CustomerId: 24 }));
    expect(component.isSalesOrderExpanded(header)).toBeFalse();
    expect(stub.clearSalesOrderDetails).toHaveBeenCalled();
    component.ngOnDestroy();
  });
});

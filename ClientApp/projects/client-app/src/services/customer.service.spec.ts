import { HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { ChildDataView, DataView, IFieldInfo } from 'jriapp-lib';
import {
  CUSTOMER_SEARCH_FIELDS,
  CustomerService,
  DEFAULT_CUSTOMER_SEARCH_FIELD,
  SALES_ORDERS_LOAD_DEBOUNCE_MS,
  compareSalesOrderHeaders,
  formatCustomerName,
  getCustomerSortCriteria,
  getSalesOrderStatusLabel,
  getSalesOrderStatusSeverity,
  isSalesCustomerEligible,
  resolveCustomerSearchField,
  setNewCustomerDefaults
} from './customer.service';

function makeCustomer(name: { first?: string | null; middle?: string | null; last?: string | null } | null) {
  if (!name) {
    return { CustomerName: null } as any;
  }
  return {
    CustomerName: {
      FirstName: name.first ?? null,
      MiddleName: name.middle ?? null,
      LastName: name.last ?? null
    }
  } as any;
}

describe('CustomerService helpers', () => {
  it('formats a full customer name from complex property parts', () => {
    expect(formatCustomerName(makeCustomer({ first: 'Ada', middle: 'M.', last: 'Lovelace' }))).toBe('Ada M. Lovelace');
    expect(formatCustomerName(makeCustomer({ first: 'Ada', last: 'Lovelace' }))).toBe('Ada Lovelace');
    expect(formatCustomerName(makeCustomer({ first: '  Ada ', middle: '  ', last: ' Lovelace ' }))).toBe('Ada Lovelace');
    expect(formatCustomerName(null)).toBe('');
    expect(formatCustomerName(makeCustomer(null))).toBe('');
  });

  it('exposes the allowlisted nested/scalar search fields', () => {
    expect(CUSTOMER_SEARCH_FIELDS.map(item => item.field)).toEqual([
      'CustomerName.LastName',
      'CustomerName.FirstName',
      'CompanyName',
      'CustomerName.Contact.EmailAddress',
      'CustomerName.Contact.Phone'
    ]);
    expect(CUSTOMER_SEARCH_FIELDS.some(item => item.field === 'CustomerName.Name')).toBeFalse();
  });

  it('resolves search fields to the allowlist or default', () => {
    expect(resolveCustomerSearchField('CompanyName')).toBe('CompanyName');
    expect(resolveCustomerSearchField('CustomerName.Contact.Phone')).toBe('CustomerName.Contact.Phone');
    expect(resolveCustomerSearchField('CustomerName.Name')).toBe(DEFAULT_CUSTOMER_SEARCH_FIELD);
    expect(resolveCustomerSearchField(null)).toBe(DEFAULT_CUSTOMER_SEARCH_FIELD);
    expect(resolveCustomerSearchField(undefined)).toBe(DEFAULT_CUSTOMER_SEARCH_FIELD);
  });

  it('sets hidden password placeholders on new customer rows', () => {
    const item: any = { PasswordHash: null, PasswordSalt: null };
    const result = setNewCustomerDefaults(item);
    expect(result).toBe(item);
    expect(item.PasswordHash).toBe('client-generated');
    expect(item.PasswordSalt).toBe('client');
    expect(item.PasswordSalt.length).toBeLessThanOrEqual(10);
  });

  it('maps Name sorting to LastName then FirstName and keeps other fields', () => {
    expect(getCustomerSortCriteria('Name', 1)).toEqual([
      { field: 'CustomerName.LastName', order: 'ASC' },
      { field: 'CustomerName.FirstName', order: 'ASC' }
    ]);
    expect(getCustomerSortCriteria('Name', -1)).toEqual([
      { field: 'CustomerName.LastName', order: 'DESC' },
      { field: 'CustomerName.FirstName', order: 'DESC' }
    ]);
    expect(getCustomerSortCriteria('CompanyName', 1)).toEqual([
      { field: 'CompanyName', order: 'ASC' }
    ]);
    expect(getCustomerSortCriteria('AddressCount', -1)).toEqual([
      { field: 'AddressCount', order: 'DESC' }
    ]);
    expect(getCustomerSortCriteria('CustomerName.Contact.Phone', 1)).toEqual([
      { field: 'CustomerName.Contact.Phone', order: 'ASC' }
    ]);
    expect(getCustomerSortCriteria('CustomerName.Name', 1)).toEqual([
      { field: 'CustomerName.LastName', order: 'ASC' },
      { field: 'CustomerName.FirstName', order: 'ASC' }
    ]);
  });

  it('sorts sales-order headers by OrderDate DESC then SalesOrderId DESC', () => {
    const first = { SalesOrderId: 1, OrderDate: new Date(2024, 0, 1) } as any;
    const second = { SalesOrderId: 2, OrderDate: new Date(2024, 0, 1) } as any;
    const newer = { SalesOrderId: 3, OrderDate: new Date(2024, 1, 1) } as any;
    const undated = { SalesOrderId: 4, OrderDate: null } as any;
    expect(compareSalesOrderHeaders(first, second)).toBeGreaterThan(0);
    expect(compareSalesOrderHeaders(newer, first)).toBeLessThan(0);
    expect(compareSalesOrderHeaders(undated, first)).toBeGreaterThan(0);
    expect(compareSalesOrderHeaders(first, first)).toBe(0);
    const sorted = [first, undated, second, newer].sort(compareSalesOrderHeaders);
    expect(sorted.map(item => item.SalesOrderId)).toEqual([3, 2, 1, 4]);
  });

  it('maps sales-order status labels and severities', () => {
    expect(getSalesOrderStatusLabel(1)).toBe('In process');
    expect(getSalesOrderStatusLabel(2)).toBe('Approved');
    expect(getSalesOrderStatusLabel(3)).toBe('Backordered');
    expect(getSalesOrderStatusLabel(4)).toBe('Rejected');
    expect(getSalesOrderStatusLabel(5)).toBe('Shipped');
    expect(getSalesOrderStatusLabel(9)).toBe('9');
    expect(getSalesOrderStatusLabel(null)).toBe('-');
    expect(getSalesOrderStatusLabel(undefined)).toBe('-');
    expect(getSalesOrderStatusSeverity(1)).toBe('info');
    expect(getSalesOrderStatusSeverity(2)).toBe('success');
    expect(getSalesOrderStatusSeverity(3)).toBe('warn');
    expect(getSalesOrderStatusSeverity(4)).toBe('danger');
    expect(getSalesOrderStatusSeverity(5)).toBe('success');
    expect(getSalesOrderStatusSeverity(9)).toBe('secondary');
  });

  it('treats only live persisted customers as eligible for sales-order loading', () => {
    const aspect = { isDetached: false, isDeleted: false, isNew: false };
    const customer: any = { CustomerId: 24, _aspect: aspect };
    expect(isSalesCustomerEligible(customer)).toBeTrue();
    expect(isSalesCustomerEligible(null)).toBeFalse();
    expect(isSalesCustomerEligible(undefined)).toBeFalse();
    expect(isSalesCustomerEligible({ ...customer, _aspect: { ...aspect, isDeleted: true } })).toBeFalse();
    expect(isSalesCustomerEligible({ ...customer, _aspect: { ...aspect, isNew: true } })).toBeFalse();
    expect(isSalesCustomerEligible({ ...customer, _aspect: { ...aspect, isDetached: true } })).toBeFalse();
    expect(isSalesCustomerEligible({ ...customer, CustomerId: null })).toBeFalse();
  });
});

function metaField(fieldName: string, dataType: any = 'String', extra: Partial<IFieldInfo> = {}): IFieldInfo {
  return {
    fieldName,
    dataType,
    isPrimaryKey: 0,
    isNullable: true,
    isReadOnly: false,
    isAutoGenerated: false,
    isNeedOriginal: true,
    maxLength: -1,
    dateConversion: 'None',
    allowClientDefault: false,
    fieldType: 'None',
    dependentOn: null,
    nested: null,
    ...extra
  } as IFieldInfo;
}

function customerMetadata() {
  const contact = metaField('Contact', 'None', {
    fieldType: 'Object',
    nested: [metaField('EmailAddress'), metaField('Phone')]
  });
  const customerName = metaField('CustomerName', 'None', {
    fieldType: 'Object',
    nested: [
      contact,
      metaField('FirstName', 'String', { isNullable: false }),
      metaField('LastName', 'String', { isNullable: false }),
      metaField('MiddleName'),
      metaField('Name', 'String', { fieldType: 'Calculated', dependentOn: 'CustomerName.FirstName,CustomerName.MiddleName,CustomerName.LastName' })
    ]
  });
  const customerFields = [
    customerName,
    metaField('CustomerId', 'Integer', { isPrimaryKey: 1, isNullable: false, isReadOnly: true, isAutoGenerated: true }),
    metaField('CompanyName'),
    metaField('ModifiedDate', 'DateTime', { isNullable: false, isReadOnly: true, isAutoGenerated: true }),
    metaField('NameStyle', 'Bool', { isNullable: false }),
    metaField('PasswordHash', 'String', { isNullable: false }),
    metaField('PasswordSalt', 'String', { isNullable: false }),
    metaField('Rowguid', 'Guid', { isNullable: false, isReadOnly: true, isAutoGenerated: true }),
    metaField('SalesPerson'),
    metaField('Suffix'),
    metaField('Title'),
    metaField('AddressCount', 'Integer', { fieldType: 'ServerCalculated' }),
    metaField('SalesOrderHeader', 'None', { fieldType: 'Navigation' })
  ];
  const salesFields = [
    metaField('SalesOrderId', 'Integer', { isPrimaryKey: 1, isNullable: false, isReadOnly: true, isAutoGenerated: true }),
    metaField('CustomerId', 'Integer', { isNullable: false }),
    metaField('OrderDate', 'Date', { isNullable: false }),
    metaField('DueDate', 'Date', { isNullable: false }),
    metaField('Status', 'Integer', { isNullable: false }),
    metaField('SalesOrderNumber', 'String', { isNullable: false, maxLength: 25, fieldType: 'ServerCalculated' }),
    metaField('TotalDue', 'Decimal', { isNullable: false, fieldType: 'ServerCalculated' }),
    metaField('ShipMethod', 'String', { isNullable: false, maxLength: 50 }),
    metaField('OnlineOrderFlag', 'Bool', { isNullable: false }),
    metaField('ModifiedDate', 'DateTime', { isNullable: false })
  ];
  return {
    dbSets: [
      { dbSetName: 'Customer', enablePaging: true, pageSize: 100, fieldInfos: customerFields },
      { dbSetName: 'SalesOrderHeader', enablePaging: false, pageSize: 100, fieldInfos: salesFields }
    ],
    associations: [{
      name: 'SalesOrderHeader_Customer',
      parentDbSetName: 'Customer',
      childDbSetName: 'SalesOrderHeader',
      childToParentName: 'Customer',
      parentToChildrenName: 'SalesOrderHeader',
      onDeleteAction: 'NoAction',
      fieldRels: [{ parentField: 'CustomerId', childField: 'CustomerId' }]
    }],
    methods: [
      {
        isQuery: true, methodName: 'ReadCustomer', methodResult: true,
        parameters: [{
          name: 'includeNav', dataType: 'Bool', isArray: false, isNullable: true,
          dateConversion: 'None', ordinal: 0
        }]
      },
      { isQuery: true, methodName: 'ReadSalesOrderHeader', methodResult: true, parameters: [] }
    ],
    serverTimezone: 0
  };
}

const customerColumns = [
  {
    name: 'CustomerName', nested: [
      { name: 'Contact', nested: [{ name: 'EmailAddress', nested: null }, { name: 'Phone', nested: null }] },
      { name: 'FirstName', nested: null },
      { name: 'LastName', nested: null },
      { name: 'MiddleName', nested: null }
    ]
  },
  { name: 'CustomerId', nested: null },
  { name: 'CompanyName', nested: null },
  { name: 'ModifiedDate', nested: null },
  { name: 'NameStyle', nested: null },
  { name: 'PasswordHash', nested: null },
  { name: 'PasswordSalt', nested: null },
  { name: 'Rowguid', nested: null },
  { name: 'SalesPerson', nested: null },
  { name: 'Suffix', nested: null },
  { name: 'Title', nested: null },
  { name: 'AddressCount', nested: null }
];

function customerRow(id: number, first: string, last: string) {
  return {
    k: String(id),
    v: [
      [['user' + id + '@example.com', '555-010' + id], first, last, ''],
      String(id),
      'Company ' + id,
      '2026-01-01T00:00:00.000Z',
      'false',
      'hash',
      'salt',
      '00000000-0000-0000-0000-00000000000' + (id % 10),
      null,
      null,
      null,
      '1'
    ]
  };
}

const salesColumns = [
  { name: 'SalesOrderId', nested: null },
  { name: 'CustomerId', nested: null },
  { name: 'OrderDate', nested: null },
  { name: 'DueDate', nested: null },
  { name: 'Status', nested: null },
  { name: 'SalesOrderNumber', nested: null },
  { name: 'TotalDue', nested: null },
  { name: 'ShipMethod', nested: null },
  { name: 'OnlineOrderFlag', nested: null },
  { name: 'ModifiedDate', nested: null }
];

function salesRow(id: number, customerId: number, orderDate: string, number: string, total: string) {
  return {
    k: String(id),
    v: [
      String(id),
      String(customerId),
      orderDate,
      orderDate,
      '5',
      number,
      total,
      'CARGO TRANSPORT 5',
      'false',
      orderDate
    ]
  };
}

function salesResponse(rows: any[]) {
  return {
    dbSetName: 'SalesOrderHeader',
    columns: salesColumns,
    rows,
    pageIndex: -1,
    pageCount: 1,
    totalCount: null,
    extraInfo: null,
    error: null,
    subsets: []
  };
}

describe('CustomerService views and sales-order loading', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let messageService: MessageService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [MessageService]
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    messageService = TestBed.inject(MessageService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  function initService() {
    const service = new CustomerService(null as any, http, messageService);
    tick();
    const metaReq = httpMock.expectOne('/api/demo/metadata/');
    metaReq.flush(customerMetadata());
    tick();
    return service;
  }

  function loadCustomers(service: CustomerService) {
    let done = false;
    service.load(0, 50).then(() => { done = true; });
    tick();
    const req = httpMock.expectOne('/api/demo/query/');
    req.flush({
      dbSetName: 'Customer',
      columns: customerColumns,
      rows: [customerRow(24, 'Ada', 'Lovelace'), customerRow(25, 'Grace', 'Hopper')],
      pageIndex: 0,
      pageCount: 1,
      totalCount: 440,
      extraInfo: null,
      error: null,
      subsets: []
    });
    tick();
    expect(done).toBeTrue();
  }

  it('creates DataView/ChildDataView after initialization and mirrors loaded customers', fakeAsync(() => {
    const service = initService();
    expect(service.customersView instanceof DataView).toBeTrue();
    expect(service.salesOrdersView instanceof ChildDataView).toBeTrue();
    expect(service.salesOrdersView.parentItem).toBeNull();
    expect(service.salesOrdersCount).toBe(0);

    loadCustomers(service);
    expect(service.customersView.items.length).toBe(2);
    expect(service.customersView.items.map(item => item.CustomerId)).toEqual([24, 25]);
    expect(service.customersView.errors).toBe(service.dbSet.errors);
    expect(service.salesOrdersDbSet).toBe(service.dbContext.dbSets.SalesOrderHeader);
  }));

  it('loads the selected customer sales headers with a CustomerId filter and projects only its rows', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer = service.dbSet.items.find(item => item.CustomerId === 24)!;

    const loadingStates: boolean[] = [];
    service.salesOrdersLoading$.subscribe(value => loadingStates.push(value));
    const counts: number[] = [];
    service.salesOrdersCount$.subscribe(value => counts.push(value));

    let result: any = null;
    let settled = false;
    service.loadSalesOrdersForCustomer(customer).then(res => { result = res; settled = true; });
    tick(SALES_ORDERS_LOAD_DEBOUNCE_MS - 1);
    httpMock.expectNone('/api/demo/query/');
    expect(settled).toBeFalse();
    expect(loadingStates[loadingStates.length - 1]).toBeTrue();
    expect(service.salesOrdersView.parentItem).toBe(customer);
    tick(1);
    const req = httpMock.expectOne('/api/demo/query/');
    expect(req.request.method).toBe('POST');
    const body = req.request.body;
    expect(body.dbSetName).toBe('SalesOrderHeader');
    expect(body.queryName).toBe('ReadSalesOrderHeader');
    expect(body.isIncludeTotalCount).toBeFalse();
    expect(body.pageIndex).toBe(-1);
    expect(body.filterInfo.filterItems).toEqual([
      { fieldName: 'CustomerId', kind: 'Equals', values: ['24'] }
    ]);
    expect(body.sortInfo.sortItems).toEqual([
      { fieldName: 'OrderDate', sortOrder: 'DESC' },
      { fieldName: 'SalesOrderId', sortOrder: 'DESC' }
    ]);
    expect(loadingStates).toContain(true);
    expect(service.salesOrdersView.parentItem).toBe(customer);

    req.flush(salesResponse([
      salesRow(71783, 24, '2004-06-01T00:00:00.000Z', 'SO71783', '100.50'),
      salesRow(71784, 24, '2004-06-15T00:00:00.000Z', 'SO71784', '200.75'),
      salesRow(90000, 25, '2004-07-01T00:00:00.000Z', 'SO90000', '50.00')
    ]));
    tick();

    expect(result).not.toBeNull();
    expect(loadingStates[loadingStates.length - 1]).toBeFalse();
    expect(service.salesOrdersCount).toBe(2);
    expect(counts[counts.length - 1]).toBe(2);
    expect(service.salesOrdersView.items.map(item => item.SalesOrderId)).toEqual([71784, 71783]);
    expect(service.salesOrdersView.items.every(item => item.CustomerId === 24)).toBeTrue();
    expect(service.salesOrdersCount).toBe(service.salesOrdersView.items.length);

    service.loadSalesOrdersForCustomer(null).then(res => { result = res; });
    tick();
    expect(result).toBeNull();
    expect(service.salesOrdersView.parentItem).toBeNull();
    expect(service.salesOrdersView.items.length).toBe(0);
    expect(service.salesOrdersCount).toBe(0);
  }));

  it('skips the backend request and clears the view for new, deleted or null customers', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer = service.dbSet.items.find(item => item.CustomerId === 24)!;
    const newCustomer: any = {
      CustomerId: null,
      _aspect: { isDetached: false, isDeleted: false, isNew: true }
    };
    const deletedCustomer: any = {
      CustomerId: 24,
      _aspect: { isDetached: false, isDeleted: true, isNew: false }
    };

    let result: any = 'pending';
    service.loadSalesOrdersForCustomer(newCustomer).then(res => { result = res; });
    tick();
    httpMock.expectNone('/api/demo/query/');
    expect(result).toBeNull();
    expect(service.salesOrdersView.parentItem).toBeNull();

    service.loadSalesOrdersForCustomer(deletedCustomer).then(res => { result = res; });
    tick();
    httpMock.expectNone('/api/demo/query/');
    expect(result).toBeNull();
    expect(service.salesOrdersCount).toBe(0);
    expect(service.salesOrdersView.parentItem).toBeNull();
    expect(customer).toBeTruthy();
  }));

  it('cancels a pending debounced sales load when the selection is cleared', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer = service.dbSet.items.find(item => item.CustomerId === 24)!;

    let result: any = 'pending';
    service.loadSalesOrdersForCustomer(customer).then(res => { result = res; });
    tick(100);
    let cleared: any = 'pending';
    service.loadSalesOrdersForCustomer(null).then(res => { cleared = res; });
    tick(SALES_ORDERS_LOAD_DEBOUNCE_MS);
    httpMock.expectNone('/api/demo/query/');
    tick();
    expect(result).toBeNull();
    expect(cleared).toBeNull();
    expect(service.salesOrdersView.parentItem).toBeNull();
    expect(service.salesOrdersView.items.length).toBe(0);
    expect(service.salesOrdersCount).toBe(0);
  }));

  it('debounces rapid customer selections and requests only the latest one after 300ms', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer24 = service.dbSet.items.find(item => item.CustomerId === 24)!;
    const customer25 = service.dbSet.items.find(item => item.CustomerId === 25)!;

    let firstResult: any = 'pending';
    service.loadSalesOrdersForCustomer(customer24).then(res => { firstResult = res; });
    tick(100);
    let secondResult: any = 'pending';
    service.loadSalesOrdersForCustomer(customer25).then(res => { secondResult = res; });
    tick(SALES_ORDERS_LOAD_DEBOUNCE_MS - 1);
    httpMock.expectNone('/api/demo/query/');
    tick(1);
    const salesReqs = httpMock.match('/api/demo/query/').filter(req => req.request.body.dbSetName === 'SalesOrderHeader');
    expect(salesReqs.length).toBe(1);
    const req = salesReqs[0];
    expect(req.request.body.filterInfo.filterItems).toEqual([
      { fieldName: 'CustomerId', kind: 'Equals', values: ['25'] }
    ]);
    req.flush(salesResponse([
      salesRow(90000, 25, '2004-07-01T00:00:00.000Z', 'SO90000', '50.00')
    ]));
    tick();

    expect(secondResult).not.toBeNull();
    expect(firstResult).toBeNull();
    expect(service.salesOrdersView.parentItem).toBe(customer25);
    expect(service.salesOrdersView.items.map(item => item.SalesOrderId)).toEqual([90000]);
  }));

  it('ignores an in-flight response from a superseded selection', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer24 = service.dbSet.items.find(item => item.CustomerId === 24)!;
    const customer25 = service.dbSet.items.find(item => item.CustomerId === 25)!;

    let firstResult: any = 'pending';
    service.loadSalesOrdersForCustomer(customer24).then(res => { firstResult = res; });
    tick(SALES_ORDERS_LOAD_DEBOUNCE_MS);
    const firstReq = httpMock.expectOne('/api/demo/query/');
    expect(firstReq.request.body.filterInfo.filterItems[0].values).toEqual(['24']);

    let secondResult: any = 'pending';
    service.loadSalesOrdersForCustomer(customer25).then(res => { secondResult = res; });
    tick(SALES_ORDERS_LOAD_DEBOUNCE_MS - 1);
    firstReq.flush(salesResponse([
      salesRow(71783, 24, '2004-06-01T00:00:00.000Z', 'SO71783', '100.50')
    ]));
    tick();
    expect(service.salesOrdersView.items.length).toBe(0);

    tick(1);
    const secondReq = httpMock.expectOne('/api/demo/query/');
    expect(secondReq.request.body.filterInfo.filterItems).toEqual([
      { fieldName: 'CustomerId', kind: 'Equals', values: ['25'] }
    ]);
    secondReq.flush(salesResponse([
      salesRow(90000, 25, '2004-07-01T00:00:00.000Z', 'SO90000', '50.00')
    ]));
    tick();

    expect(secondResult).not.toBeNull();
    expect(firstResult).toBeNull();
    expect(service.salesOrdersView.parentItem).toBe(customer25);
    expect(service.salesOrdersView.items.map(item => item.SalesOrderId)).toEqual([90000]);
  }));
});

import { HttpClient, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MessageService } from 'primeng/api';
import { ChildDataView, DataView, IFieldInfo } from 'jriapp-lib';
import {
  CUSTOMER_SEARCH_FIELDS,
  CustomerService,
  DEFAULT_CUSTOMER_SEARCH_FIELD,
  SALES_ORDERS_LOAD_DEBOUNCE_MS,
  compareSalesOrderDetails,
  compareSalesOrderHeaders,
  formatCustomerName,
  getCustomerSortCriteria,
  getSalesOrderStatusLabel,
  getSalesOrderStatusSeverity,
  isSalesCustomerEligible,
  isSalesOrderHeaderEligible,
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

  it('sorts sales-order details by SalesOrderDetailId and validates header eligibility', () => {
    const first = { SalesOrderId: 71783, SalesOrderDetailId: 110710 } as any;
    const second = { SalesOrderId: 71783, SalesOrderDetailId: 110711 } as any;
    expect(compareSalesOrderDetails(first, second)).toBeLessThan(0);
    expect(compareSalesOrderDetails(second, first)).toBeGreaterThan(0);
    expect(compareSalesOrderDetails(first, first)).toBe(0);
    expect([second, first].sort(compareSalesOrderDetails).map(item => item.SalesOrderDetailId))
      .toEqual([110710, 110711]);

    const aspect = { isDetached: false, isDeleted: false, isNew: false };
    const header: any = { SalesOrderId: 71783, _aspect: aspect };
    expect(isSalesOrderHeaderEligible(header)).toBeTrue();
    expect(isSalesOrderHeaderEligible(null)).toBeFalse();
    expect(isSalesOrderHeaderEligible(undefined)).toBeFalse();
    expect(isSalesOrderHeaderEligible({ ...header, _aspect: { ...aspect, isDeleted: true } })).toBeFalse();
    expect(isSalesOrderHeaderEligible({ ...header, _aspect: { ...aspect, isNew: true } })).toBeFalse();
    expect(isSalesOrderHeaderEligible({ ...header, _aspect: { ...aspect, isDetached: true } })).toBeFalse();
    expect(isSalesOrderHeaderEligible({ ...header, SalesOrderId: null })).toBeFalse();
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
    metaField('ModifiedDate', 'DateTime', { isNullable: false }),
    metaField('SalesOrderDetail', 'None', { fieldType: 'Navigation' })
  ];
  const detailFields = [
    metaField('SalesOrderId', 'Integer', { isPrimaryKey: 1, isNullable: false, isReadOnly: true, allowClientDefault: true }),
    metaField('SalesOrderDetailId', 'Integer', { isPrimaryKey: 2, isNullable: false, isReadOnly: true, isAutoGenerated: true }),
    metaField('LineTotal', 'Decimal', { isNullable: false, fieldType: 'ServerCalculated' }),
    metaField('ModifiedDate', 'DateTime', { isNullable: false, isAutoGenerated: true }),
    metaField('OrderQty', 'Integer', { isNullable: false }),
    metaField('ProductId', 'Integer', { isNullable: false }),
    metaField('ProductName', 'String', { fieldType: 'Calculated', dependentOn: 'ProductId', isReadOnly: true }),
    metaField('Rowguid', 'Guid', { isNullable: false, isAutoGenerated: true }),
    metaField('UnitPrice', 'Decimal', { isNullable: false }),
    metaField('UnitPriceDiscount', 'Decimal', { isNullable: false })
  ];
  return {
    dbSets: [
      { dbSetName: 'Customer', enablePaging: true, pageSize: 100, fieldInfos: customerFields },
      { dbSetName: 'SalesOrderHeader', enablePaging: false, pageSize: 100, fieldInfos: salesFields },
      { dbSetName: 'SalesOrderDetail', enablePaging: false, pageSize: 100, fieldInfos: detailFields }
    ],
    associations: [{
      name: 'SalesOrderHeader_Customer',
      parentDbSetName: 'Customer',
      childDbSetName: 'SalesOrderHeader',
      childToParentName: 'Customer',
      parentToChildrenName: 'SalesOrderHeader',
      onDeleteAction: 'NoAction',
      fieldRels: [{ parentField: 'CustomerId', childField: 'CustomerId' }]
    }, {
      name: 'SalesOrderDetail_SalesOrder',
      parentDbSetName: 'SalesOrderHeader',
      childDbSetName: 'SalesOrderDetail',
      childToParentName: 'SalesOrder',
      parentToChildrenName: 'SalesOrderDetail',
      onDeleteAction: 'NoAction',
      fieldRels: [{ parentField: 'SalesOrderId', childField: 'SalesOrderId' }]
    }],
    methods: [
      {
        isQuery: true, methodName: 'ReadCustomer', methodResult: true,
        parameters: [{
          name: 'includeNav', dataType: 'Bool', isArray: false, isNullable: true,
          dateConversion: 'None', ordinal: 0
        }]
      },
      { isQuery: true, methodName: 'ReadSalesOrderHeader', methodResult: true, parameters: [] },
      { isQuery: true, methodName: 'ReadSalesOrderDetail', methodResult: true, parameters: [] }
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

const detailColumns = [
  { name: 'SalesOrderId', nested: null },
  { name: 'SalesOrderDetailId', nested: null },
  { name: 'LineTotal', nested: null },
  { name: 'ModifiedDate', nested: null },
  { name: 'OrderQty', nested: null },
  { name: 'ProductId', nested: null },
  { name: 'Rowguid', nested: null },
  { name: 'UnitPrice', nested: null },
  { name: 'UnitPriceDiscount', nested: null }
];

function detailRow(
  orderId: number,
  detailId: number,
  productId: number,
  qty: number,
  unitPrice: string,
  lineTotal: string
) {
  return {
    k: `${orderId};${detailId}`,
    v: [
      String(orderId),
      String(detailId),
      lineTotal,
      '2026-01-01T00:00:00.000Z',
      String(qty),
      String(productId),
      '00000000-0000-0000-0000-00000000000' + (detailId % 10),
      unitPrice,
      '0.0000'
    ]
  };
}

function salesDetailsResponse(rows: any[]) {
  return {
    dbSetName: 'SalesOrderDetail',
    columns: detailColumns,
    rows,
    pageIndex: -1,
    pageCount: 1,
    totalCount: null,
    extraInfo: null,
    error: null,
    subsets: []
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
      providers: [provideHttpClient(), provideHttpClientTesting(), MessageService]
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

  function loadSalesHeaders(service: CustomerService, customer: any, rows: any[]) {
    let done = false;
    service.loadSalesOrdersForCustomer(customer).then(() => { done = true; });
    tick(SALES_ORDERS_LOAD_DEBOUNCE_MS);
    const req = httpMock.expectOne('/api/demo/query/');
    expect(req.request.body.dbSetName).toBe('SalesOrderHeader');
    req.flush(salesResponse(rows));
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

  it('defers repeated parent/detail/loading work to the first selection of a debounce burst', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer24 = service.dbSet.items.find(item => item.CustomerId === 24)!;
    const customer25 = service.dbSet.items.find(item => item.CustomerId === 25)!;
    const clearSpy = spyOn(service, 'clearSalesOrderDetails').and.callThrough();
    const loadingEvents: boolean[] = [];
    service.salesOrdersLoading$.subscribe(value => loadingEvents.push(value));

    let result: any = 'pending';
    service.loadSalesOrdersForCustomer(customer24).then(res => { result = res; });
    tick(100);
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(service.salesOrdersView.parentItem).toBe(customer24);
    expect(loadingEvents.filter(v => v).length).toBe(1);

    service.loadSalesOrdersForCustomer(customer25).then(res => { result = res; });
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(service.salesOrdersView.parentItem).toBe(customer24);
    expect(loadingEvents.filter(v => v).length).toBe(1);

    tick(SALES_ORDERS_LOAD_DEBOUNCE_MS - 1);
    httpMock.expectNone('/api/demo/query/');
    tick(1);
    const req = httpMock.expectOne('/api/demo/query/');
    expect(req.request.body.filterInfo.filterItems).toEqual([
      { fieldName: 'CustomerId', kind: 'Equals', values: ['25'] }
    ]);
    expect(service.salesOrdersView.parentItem).toBe(customer25);
    req.flush(salesResponse([
      salesRow(90000, 25, '2004-07-01T00:00:00.000Z', 'SO90000', '50.00')
    ]));
    tick();
    expect(result).not.toBeNull();
    expect(loadingEvents[loadingEvents.length - 1]).toBeFalse();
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

  it('creates cached detail views, loads SalesOrderDetail rows and appends multiple expanded orders', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer = service.dbSet.items.find(item => item.CustomerId === 24)!;
    loadSalesHeaders(service, customer, [
      salesRow(71783, 24, '2004-06-01T00:00:00.000Z', 'SO71783', '100.50'),
      salesRow(71784, 24, '2004-06-15T00:00:00.000Z', 'SO71784', '200.75')
    ]);
    const header = service.salesOrdersView.items.find(item => item.SalesOrderId === 71783)!;
    const header2 = service.salesOrdersView.items.find(item => item.SalesOrderId === 71784)!;
    const view = service.getSalesOrderDetailsView(header);
    expect(view instanceof ChildDataView).toBeTrue();
    expect(service.getSalesOrderDetailsView(header)).toBe(view);
    expect(view!.parentItem).toBe(header);
    expect(service.getSalesOrderDetailsView(null)).toBeNull();
    expect(service.getSalesOrderDetailsView({ ...header, _aspect: { ...header._aspect, isDeleted: true } } as any)).toBeNull();

    let result: any = null;
    service.loadSalesOrderDetails(header).then(res => { result = res; });
    tick();
    const req = httpMock.expectOne('/api/demo/query/');
    expect(req.request.method).toBe('POST');
    const body = req.request.body;
    expect(body.dbSetName).toBe('SalesOrderDetail');
    expect(body.queryName).toBe('ReadSalesOrderDetail');
    expect(body.isIncludeTotalCount).toBeFalse();
    expect(body.pageIndex).toBe(-1);
    expect(body.filterInfo.filterItems).toEqual([
      { fieldName: 'SalesOrderId', kind: 'Equals', values: ['71783'] }
    ]);
    expect(body.sortInfo.sortItems).toEqual([
      { fieldName: 'SalesOrderDetailId', sortOrder: 'ASC' }
    ]);
    req.flush(salesDetailsResponse([
      detailRow(71783, 110711, 939, 6, '37.2540', '223.524000'),
      detailRow(71783, 110710, 738, 4, '202.3320', '809.328000')
    ]));
    tick();

    expect(result).not.toBeNull();
    expect(view!.items.map(item => item.SalesOrderDetailId)).toEqual([110710, 110711]);
    expect(view!.items.every(item => item.SalesOrderId === 71783)).toBeTrue();

    // Cached re-expand does not send another request.
    let cachedResult: any = 'pending';
    service.loadSalesOrderDetails(header).then(res => { cachedResult = res; });
    tick();
    httpMock.expectNone('/api/demo/query/');
    expect(cachedResult).toBeNull();
    expect(view!.items.length).toBe(2);

    // Expanding a second order appends its rows without clearing the first view's rows.
    let result2: any = null;
    service.loadSalesOrderDetails(header2).then(res => { result2 = res; });
    tick();
    const req2 = httpMock.expectOne('/api/demo/query/');
    expect(req2.request.body.filterInfo.filterItems).toEqual([
      { fieldName: 'SalesOrderId', kind: 'Equals', values: ['71784'] }
    ]);
    req2.flush(salesDetailsResponse([
      detailRow(71784, 110720, 999, 1, '10.0000', '10.0000')
    ]));
    tick();

    expect(result2).not.toBeNull();
    const view2 = service.getSalesOrderDetailsView(header2)!;
    expect(view2.parentItem).toBe(header2);
    expect(view!.items.map(item => item.SalesOrderDetailId)).toEqual([110710, 110711]);
    expect(view2.items.map(item => item.SalesOrderDetailId)).toEqual([110720]);
    expect(service.salesOrderDetailsDbSet.items.length).toBe(3);
  }));

  it('dedupes in-flight detail requests and skips invalid headers', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer = service.dbSet.items.find(item => item.CustomerId === 24)!;
    loadSalesHeaders(service, customer, [
      salesRow(71783, 24, '2004-06-01T00:00:00.000Z', 'SO71783', '100.50')
    ]);
    const header = service.salesOrdersView.items[0];

    let first: any = 'pending';
    let second: any = 'pending';
    service.loadSalesOrderDetails(header).then(res => { first = res; });
    service.loadSalesOrderDetails(header).then(res => { second = res; });
    tick();
    const req = httpMock.expectOne('/api/demo/query/');
    req.flush(salesDetailsResponse([
      detailRow(71783, 110710, 738, 4, '202.3320', '809.328000')
    ]));
    tick();
    expect(first).not.toBeNull();
    expect(second).toBe(first);

    const newHeader: any = {
      SalesOrderId: 999,
      _aspect: { isDetached: false, isDeleted: false, isNew: true }
    };
    let invalid: any = 'pending';
    service.loadSalesOrderDetails(newHeader).then(res => { invalid = res; });
    tick();
    httpMock.expectNone('/api/demo/query/');
    expect(invalid).toBeNull();
    expect(service.getSalesOrderDetailsView(newHeader)).toBeNull();
  }));

  it('clears detail views/rows on customer change and ignores stale detail responses', fakeAsync(() => {
    const service = initService();
    loadCustomers(service);
    const customer = service.dbSet.items.find(item => item.CustomerId === 24)!;
    loadSalesHeaders(service, customer, [
      salesRow(71783, 24, '2004-06-01T00:00:00.000Z', 'SO71783', '100.50')
    ]);
    const header = service.salesOrdersView.items[0];

    let result: any = 'pending';
    service.loadSalesOrderDetails(header).then(res => { result = res; });
    tick();
    const req = httpMock.expectOne('/api/demo/query/');
    service.clearSalesOrderDetails();
    tick();
    if (!req.cancelled) {
      req.flush(salesDetailsResponse([
        detailRow(71783, 110710, 738, 4, '202.3320', '809.328000')
      ]));
      tick();
    }
    expect(result).toBeNull();
    expect(service.salesOrderDetailsDbSet.items.length).toBe(0);
    expect(service.getSalesOrderDetailsView(header)).not.toBeNull();
    expect(service.salesOrderDetailsDbSet.items.length).toBe(0);

    // Load details again then clear via customer selection change.
    let result2: any = null;
    service.loadSalesOrderDetails(header).then(res => { result2 = res; });
    tick();
    const req2 = httpMock.expectOne('/api/demo/query/');
    req2.flush(salesDetailsResponse([
      detailRow(71783, 110710, 738, 4, '202.3320', '809.328000')
    ]));
    tick();
    expect(result2).not.toBeNull();
    expect(service.salesOrderDetailsDbSet.items.length).toBe(1);

    service.loadSalesOrdersForCustomer(null);
    tick();
    expect(service.salesOrderDetailsDbSet.items.length).toBe(0);
    expect(service.salesOrdersDbSet.items.length).toBe(0);
  }));
});

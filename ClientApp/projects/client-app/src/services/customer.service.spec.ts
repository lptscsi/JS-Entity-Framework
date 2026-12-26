import {
  CUSTOMER_SEARCH_FIELDS,
  DEFAULT_CUSTOMER_SEARCH_FIELD,
  formatCustomerName,
  getCustomerSortCriteria,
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
});

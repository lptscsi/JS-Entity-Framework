import { Component } from '@angular/core';
import { MenuItem } from 'primeng/api';

@Component({
  selector: 'app-db-shell',
  templateUrl: './db-shell.component.html',
  styleUrls: ['./db-shell.component.scss']
})
export class DbShellComponent {
  readonly items: MenuItem[] = [
    { label: 'Products', icon: 'pi pi-box', routerLink: '/db/products' },
    { label: 'Customers', icon: 'pi pi-users', routerLink: '/db/customers' },
    { label: 'Product Categories', icon: 'pi pi-list', routerLink: '/db/product-categories' },
    { label: 'Product Models', icon: 'pi pi-tags', routerLink: '/db/product-models' }
  ];
}

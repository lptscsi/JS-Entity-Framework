import { Component, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

interface DbTab {
  label: string;
  icon: string;
  value: string;
}

@Component({
  selector: 'app-db-shell',
  templateUrl: './db-shell.component.html',
  styleUrls: ['./db-shell.component.scss'],
  standalone: false
})
export class DbShellComponent implements OnInit, OnDestroy {
  readonly items: DbTab[] = [
    { label: 'Products', icon: 'pi pi-box', value: '/db/products' },
    { label: 'Customers', icon: 'pi pi-users', value: '/db/customers' },
    { label: 'Dynamic', icon: 'pi pi-table', value: '/db/dynamic' },
    { label: 'Product Categories', icon: 'pi pi-list', value: '/db/product-categories' },
    { label: 'Product Models', icon: 'pi pi-tags', value: '/db/product-models' }
  ];

  activeValue = '/db/products';
  private readonly subs = new Subscription();

  constructor(private readonly router: Router) { }

  ngOnInit(): void {
    this.activeValue = this.resolveActive(this.router.url);
    this.subs.add(
      this.router.events.pipe(filter(event => event instanceof NavigationEnd)).subscribe(() => {
        this.activeValue = this.resolveActive(this.router.url);
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  onValueChange(value: string | number): void {
    const url = String(value);
    if (url !== this.activeValue) {
      void this.router.navigateByUrl(url);
    }
  }

  private resolveActive(url: string): string {
    const found = this.items.find(item => url.startsWith(item.value));
    return found ? found.value : '/db/products';
  }
}

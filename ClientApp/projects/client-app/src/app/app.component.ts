import { Component, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { MenuItem } from 'primeng/api';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

@Component({
  standalone: false,
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss']
})
export class AppComponent implements OnInit, OnDestroy {
  readonly appTitle = 'JRIApp Demo';
  menuItems: MenuItem[] = [];
  private readonly subs = new Subscription();

  constructor(private readonly router: Router, private readonly titleService: Title) { }

  ngOnInit(): void {
    this.menuItems = [
      {
        label: 'Database',
        icon: 'pi pi-database',
        routerLink: '/db',
        routerLinkActiveOptions: { exact: false }
      },
      {
        label: 'Archive', icon: 'pi pi-folder-open', routerLink: '/archive'
      },
      {
        label: 'Tree',
        icon: 'pi pi-sitemap',
        routerLink: '/tree',
        routerLinkActiveOptions: { exact: false }
      },
      {
        label: 'About',
        icon: 'pi pi-info-circle',
        routerLink: '/about',
        routerLinkActiveOptions: { exact: false }
      }
    ];
    this.updateTitle();
    this.subs.add(
      this.router.events.pipe(filter(event => event instanceof NavigationEnd))
        .subscribe(() => this.updateTitle())
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  private updateTitle(): void {
    let route = this.router.routerState.snapshot.root;
    while (route.firstChild) {
      route = route.firstChild;
    }
    const pageTitle = route.data?.['title'] as string | undefined;
    this.titleService.setTitle(pageTitle ? `${pageTitle} — ${this.appTitle}` : this.appTitle);
  }
}

import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AboutComponent } from './about/about.component';
import { DbShellComponent } from './db-sample/db-shell.component';
import { ProductsComponent } from './db-sample/products/products.component';
import { CustomersComponent } from './db-sample/customers/customers.component';
import { ArchiveComponent } from './archive/archive.component';
import { DynamicComponent } from './db-sample/dynamic/dynamic.component';
import { ReadOnlyEntityComponent } from './db-sample/readonly-entity/readonly-entity.component';
import { PageNotFoundComponent } from './page-not-found/page-not-found.component';
import { TreeSampleComponent } from './tree-sample/tree-sample.component';


const routes: Routes = [
  { path: 'archive', component: ArchiveComponent,
    canDeactivate: [(page: ArchiveComponent) => page.canLeave()], data: { title: '<ORGANIZATION_115>' } },
  {
    path: "",
    redirectTo: "/db",
    pathMatch: "full"
  },
  {
    path: "db",
    component: DbShellComponent,
    data: { title: "Database" },
    children: [
      {
        path: "",
        redirectTo: "products",
        pathMatch: "full"
      },
      {
        path: "products",
        component: ProductsComponent,
        data: { title: "Products" }
      },
      {
        path: "customers",
        component: CustomersComponent,
        data: { title: "Customers" }
      },
      {
        path: "dynamic",
        component: DynamicComponent,
        data: { title: "Dynamic" }
      },
      {
        path: "product-categories",
        component: ReadOnlyEntityComponent,
        data: { title: "Product Categories", entity: "categories" }
      },
      {
        path: "product-models",
        component: ReadOnlyEntityComponent,
        data: { title: "Product Models", entity: "models" }
      }
    ]
  },
  {
    path: "tree",
    component: TreeSampleComponent,
    data: { title: "Folder tree" }
  },
  {
    path: "about",
    component: AboutComponent,
    data: { title: "About" }
  },
  {
    path: "**",
    component: PageNotFoundComponent,
    data: { title: "Page not found" }
  }

];



@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }

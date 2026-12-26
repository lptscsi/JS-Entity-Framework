import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';

import { PageNotFoundComponent } from './page-not-found/page-not-found.component';
import { DbShellComponent } from './db-sample/db-shell.component';
import { ProductsComponent } from './db-sample/products/products.component';
import { ProductEditorDialogComponent } from './db-sample/products/product-editor-dialog/product-editor-dialog.component';
import { CustomersComponent } from './db-sample/customers/customers.component';
import { CustomerEditorDialogComponent } from './db-sample/customers/customer-editor-dialog/customer-editor-dialog.component';
import { ReadOnlyEntityComponent } from './db-sample/readonly-entity/readonly-entity.component';
import { TreeSampleComponent } from './tree-sample/tree-sample.component';
import { AboutComponent } from './about/about.component';

import { TableModule } from 'primeng/table';
import { PaginatorModule } from 'primeng/paginator';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { MenubarModule } from 'primeng/menubar';
import { DialogModule } from 'primeng/dialog';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { ToolbarModule } from 'primeng/toolbar';
import { TagModule } from 'primeng/tag';
import { BadgeModule } from 'primeng/badge';
import { TooltipModule } from 'primeng/tooltip';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { TabMenuModule } from 'primeng/tabmenu';
import { DropdownModule } from 'primeng/dropdown';
import { TreeModule } from 'primeng/tree';
import { InputSwitchModule } from 'primeng/inputswitch';
import { MessageService, ConfirmationService } from 'primeng/api';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { BindDirective } from '../directives/bind.directive';
import { DataSourceDirective } from '../directives/datasource.directive';
import {
  TableJriapDirective
} from '../directives/table-jriap.directive';



@NgModule({
  declarations: [
    AppComponent,
    BindDirective,
    DataSourceDirective,
    TableJriapDirective,
    PageNotFoundComponent,
    DbShellComponent,
    ProductsComponent,
    ProductEditorDialogComponent,
    CustomersComponent,
    CustomerEditorDialogComponent,
    ReadOnlyEntityComponent,
    TreeSampleComponent,
    AboutComponent
  ],
  imports: [
    CommonModule,
    BrowserModule,
    BrowserAnimationsModule,
    AppRoutingModule,
    FormsModule,
    ReactiveFormsModule,
    HttpClientModule,
    TableModule,
    PaginatorModule,
    ButtonModule,
    InputTextModule,
    InputNumberModule,
    InputTextareaModule,
    MenubarModule,
    DialogModule,
    ConfirmDialogModule,
    ToastModule,
    ToolbarModule,
    TagModule,
    BadgeModule,
    TooltipModule,
    ProgressSpinnerModule,
    TabMenuModule,
    DropdownModule,
    TreeModule,
    InputSwitchModule
  ],
  providers: [MessageService, ConfirmationService],
  bootstrap: [AppComponent]
})
export class AppModule { }

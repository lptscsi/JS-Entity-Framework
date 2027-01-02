import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { provideHttpClient } from '@angular/common/http';

import { PageNotFoundComponent } from './page-not-found/page-not-found.component';
import { DbShellComponent } from './db-sample/db-shell.component';
import { ProductsComponent } from './db-sample/products/products.component';
import { ProductEditorDialogComponent } from './db-sample/products/product-editor-dialog/product-editor-dialog.component';
import { CustomersComponent } from './db-sample/customers/customers.component';
import { CustomerEditorDialogComponent } from './db-sample/customers/customer-editor-dialog/customer-editor-dialog.component';
import { ArchiveComponent } from './archive/archive.component';
import { AttachmentComponent } from './archive/attachment.component';
import { WorkerComponent } from './archive/worker.component';
import { BatchComponent } from './archive/batch.component';
import { ArchiveSearchComponent } from './archive/archive-search.component';
import { DynamicComponent } from './db-sample/dynamic/dynamic.component';
import { DynamicRecordDialogComponent } from './db-sample/dynamic/dynamic-record-dialog/dynamic-record-dialog.component';
import { DynamicSchemaDialogComponent } from './db-sample/dynamic/dynamic-schema-dialog/dynamic-schema-dialog.component';
import { ReadOnlyEntityComponent } from './db-sample/readonly-entity/readonly-entity.component';
import { TreeSampleComponent } from './tree-sample/tree-sample.component';
import { AboutComponent } from './about/about.component';

import { TableModule } from 'primeng/table';
import { PaginatorModule } from 'primeng/paginator';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputNumberModule } from 'primeng/inputnumber';
import { MenubarModule } from 'primeng/menubar';
import { DialogModule } from 'primeng/dialog';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { ToolbarModule } from 'primeng/toolbar';
import { TagModule } from 'primeng/tag';
import { BadgeModule } from 'primeng/badge';
import { TooltipModule } from 'primeng/tooltip';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { TabsModule } from 'primeng/tabs';
import { SelectModule } from 'primeng/select';
import { TreeModule } from 'primeng/tree';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { MessageService, ConfirmationService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import Lara from '@primeuix/themes/lara';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { BindDirective } from '../directives/bind.directive';
import { DataSourceDirective } from '../directives/datasource.directive';
import {
  TableJriapDirective
} from '../directives/table-jriap.directive';



const AppThemePreset = {
  ...Lara,
  semantic: {
    ...Lara.semantic,
    primary: {
      50: '{blue.50}',
      100: '{blue.100}',
      200: '{blue.200}',
      300: '{blue.300}',
      400: '{blue.400}',
      500: '{blue.500}',
      600: '{blue.600}',
      700: '{blue.700}',
      800: '{blue.800}',
      900: '{blue.900}',
      950: '{blue.950}'
    }
  }
};

@NgModule({
  declarations: [
    ArchiveComponent,
    AttachmentComponent,
    WorkerComponent,
    BatchComponent,
    ArchiveSearchComponent,
    AppComponent,
    TableJriapDirective,
    PageNotFoundComponent,
    DbShellComponent,
    ProductsComponent,
    ProductEditorDialogComponent,
    CustomersComponent,
    CustomerEditorDialogComponent,
    DynamicComponent,
    DynamicRecordDialogComponent,
    DynamicSchemaDialogComponent,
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
    BindDirective,
    DataSourceDirective,
    TableModule,
    PaginatorModule,
    ButtonModule,
    InputTextModule,
    InputNumberModule,
    MenubarModule,
    DialogModule,
    ConfirmDialogModule,
    ToastModule,
    ToolbarModule,
    TagModule,
    BadgeModule,
    TooltipModule,
    ProgressSpinnerModule,
    TabsModule,
    SelectModule,
    TreeModule,
    ToggleSwitchModule
  ],
  providers: [
    provideHttpClient(),
    MessageService,
    ConfirmationService,
    providePrimeNG({
      theme: {
        preset: AppThemePreset,
        options: {
          darkModeSelector: '.app-dark',
          cssLayer: false
        }
      }
    })
  ],
  bootstrap: [AppComponent]
})
export class AppModule { }

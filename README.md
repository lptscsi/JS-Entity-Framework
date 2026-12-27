# JS-Entity-Framework (JRIAppAngular)

An enterprise-grade, client-side Entity Framework that brings the power of a complete `DbContext` to the browser, backed by a robust .NET RIA Data Service backend. 

📖 **[Project Wiki](https://github.com/lptscsi/JS-Entity-Framework/wiki)** — documentation, guides, and examples.

Inspired by the structured data-management patterns of Silverlight RIA Services, this framework bridges the gap between complex HTML5 client-side applications (like Angular) and .NET Core backend ecosystems.

This implementation uses **PostgreSQL 16** running the standard **AdventureWorksLT (Lightweight)** sample database.

## Key Features

* **Client-Side DbContext:** Full support for tracking entities, data modifications, and operational states natively in the browser.
* **Unit of Work Pattern:** Modify multiple records across detached data models or distinct forms, then **reject or submit updates in a single transaction**.
* **Two-Way Data Binding:** Seamlessly synchronize HTML form inputs with Entity properties using the `[bind]` / `[datasource]` Angular directives.
* **Component UI Ready:** Validated with PrimeNG 19 `p-table` components for data editing, change tracking, and nested detail grids.

## Repository Architecture Breakdown

The project follows a clean **Decoupled Architecture** split across distinct layers:

### 📱 Frontend Client (TypeScript / Angular)
* **`ClientApp/`**: Standalone Angular workspace containing the client framework library (`jriapp-lib`) and the demo application (`ClientApp`). It is started separately from the backend and consumes it through the `/api` endpoints. Includes components integrated with PrimeNG tables.

### ⚙️ Core Data & Transport Service (.NET Core / C#)
* **`RIAPP.DataService/`**: The fundamental core backend package implementing the RIA-based data service. It marshals tracking changes, handles client change-sets, and serializes transactions.
* **`RIAPP.DataService.EFCore/`**: The specialized extension package providing a robust translation bridge between the RIA transport layer and Entity Framework Core.

### 🏢 Demo Enterprise Application Layers (C#)
* **`Application/`**: ASP.NET Core host that exposes the data services as an HTTP API (`/api/demo`, `/api/folders`, and `/api/dynamic`). It does not embed or launch the frontend.
* **`RIAppDemo.DAL/`**: Data Access Layer containing the EF Core context maps, database model scaffoldings, and configurations for the **AdventureWorksLT** database.
* **`RIAppDemo.BLL/`**: Business Logic Layer containing data services, domain logic operations, custom validation rules, query processing endpoints, and the runtime-metadata dynamic demo (persisted to `Application/App_Data/dynamic-demo.json`).
* **`Extensions.Logging.RollingFile/`**: Dedicated diagnostics module enabling safe server-side file rolling logs to trace incoming transaction sets.

## Prerequisites

Before running the project, ensure you have the following installed:
* [Node.js](https://nodejs.org) (LTS version) and npm
* [.NET 9 SDK](https://dotnet.microsoft.com/download/dotnet/9.0)
* [PostgreSQL 16](https://www.postgresql.org/download/) with `psql` available on `PATH`
* [Google Chrome](https://www.google.com/chrome/) for running the Karma unit tests

## Getting Started

### 1. Database Setup
1. Create and seed the `"jriapp-demo-db"` database with the checked-in script (it drops/recreates that disposable demo database and touches only its `"SalesLT"` schema; run it from the repository root):

   ```powershell
   $env:PGPASSWORD = '<local-postgres-password>'
   psql -h localhost -U postgres -d postgres -v ON_ERROR_STOP=1 -f DOCS/postgresql/create-jriapp-demo-db.sql
   ```

   The script creates the `"SalesLT"` schema/tables/constraints/indexes/generated columns/identity sequences and loads the AdventureWorksLT baseline (294 products, 440 customers, 32 sales-order headers, 542 sales-order details, 41 product categories, 128 product models). Do not commit the password anywhere. The seed data was exported from the existing AdventureWorksLT baseline.
2. The default local connection is configured under `ConnectionStrings:DBConnectionStringADW` in `Application/appsettings.json`:

   ```json
   {
     "ConnectionStrings": {
       "DBConnectionStringADW": "Host=localhost;Database=jriapp-demo-db;Username=postgres;Password=YOUR_PASSWORD;Include Error Detail=true"
     }
   }
   ```

   For another local PostgreSQL account or server, override it with the `ConnectionStrings__DBConnectionStringADW` environment variable (or user secrets) instead of committing credentials. The backend uses `Npgsql.EntityFrameworkCore.PostgreSQL` (`UseNpgsql`) only.

### 2. Start the Backend
The backend is a standalone HTTP API. From the repository root:
```bash
dotnet run --project Application
```
It listens on `https://localhost:5001` and `http://localhost:5000` (see `Application/Properties/launchSettings.json`); the frontend dev proxy targets `https://127.0.0.1:5001`. The backend serves API routes only (`/` is not a web page).

### 3. Install Client Dependencies
The frontend lives in its own workspace. Navigate to the `ClientApp` directory and restore npm dependencies:
```bash
cd ClientApp
npm install
```

### 4. Build the Framework Library
Compile the underlying `jriapp-lib` library via the Angular CLI before building or serving the main app (it must be rebuilt after every change under `projects/jriapp-lib/`):
```bash
cd ClientApp
npx ng build jriapp-lib
```
If you start the app with `npm start`, its `prestart` script runs this build automatically. Do not run `ng build jriapp-lib` while `ng serve` is running — ng-packagr recreates `dist/jriapp-lib` and can break the running dev server; restart `npm start` if that happens.

### 5. Start the Frontend
Start the Angular development server:
```bash
cd ClientApp
npm start
```
Open `http://127.0.0.1:4200` (the root redirects to `/db` → `/db/products`). The frontend is not served or launched by the backend, so it must be started explicitly. Its development server forwards `/api` requests to the backend (see `ClientApp/proxy.conf.json`), so both processes have to be running. The dev server host and proxy target are pinned to `127.0.0.1` on purpose (Node may resolve `localhost` to `[::1]` and connections to `[::1]` can fail in restricted environments).

## Architectural Design Pattern

```text
[ Angular UI ] <== (Two-Way Binding) ==> [ Client DbContext / Entities ]
||
(JSON Change-Set)
||
/
[ EF Core DbContext ] <=============== [ RIAPP.DataService.EFCore Layer ]
||
/
[ PostgreSQL 16 (AdventureWorksLT) ]
```


### 1. Backend Entity Modeling (EF Core)
Your `RIAppDemo.DAL` tracks tables like `Customer`, `Product`, and `SalesOrderHeader` using normal DB mapping:

```csharp
// Example context binding inside RIAppDemo.DAL
public class AdventureWorksContext : DbContext
{
    public DbSet<Customer> Customers { get; set; }
    public DbSet<Product> Products { get; set; }
}
```

### 2. Frontend Consumption (Angular)
The client-side DbContext consumes the server endpoints exposed by the RIA service layer to populate entity properties seamlessly. Data elements utilize specialized properties to mirror state tracking instantly:

```html
<!-- Example of structural data binding mapping on client fields -->
<form [formGroup]="customerForm" [datasource]="customer" (ngSubmit)="save()">
  <input formControlName="firstName" bind bindPath="CustomerName.FirstName" bindMode="TwoWay" />
</form>
<button type="button" (click)="customerService.submit()">Submit Single Transaction</button>
```

## License

This project is licensed under the [MIT License](LICENSE).
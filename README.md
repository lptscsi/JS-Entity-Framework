# JS-Entity-Framework (JRIAppAngular)

An enterprise-grade, client-side Entity Framework that brings the power of a complete `DbContext` to the browser, backed by a robust .NET RIA Data Service backend. 

📖 **[Project Wiki](https://github.com/lptscsi/JS-Entity-Framework/wiki)** — documentation, guides, and examples.

Inspired by the structured data-management patterns of Silverlight RIA Services, this framework bridges the gap between complex HTML5 client-side applications (like Angular) and .NET Core backend ecosystems.

This implementation uses **Microsoft SQL Server** running the standard **AdventureWorksLT (Lightweight)** sample database.

## Key Features

* **Client-Side DbContext:** Full support for tracking entities, data modifications, and operational states natively in the browser.
* **Unit of Work Pattern:** Modify multiple records across detached data models or distinct forms, then **reject or submit updates in a single transaction**.
* **Two-Way Data Binding:** Seamlessly synchronize HTML form inputs with Entity properties using custom Angular directives.
* **Component UI Ready:** Validated to support data editing and change tracking on advanced table components like **PrimeNG DataTables**.

## Repository Architecture Breakdown

The project follows a clean **Decoupled Architecture** split across distinct layers:

### 📱 Frontend Client (TypeScript / Angular)
* **`ClientApp/`**: Standalone Angular workspace containing the client framework library (`jriapp-lib`) and the demo application (`ClientApp`). It is started separately from the backend and consumes it through the `/api` endpoints. Includes components integrated with PrimeNG tables.

### ⚙️ Core Data & Transport Service (.NET Core / C#)
* **`RIAPP.DataService/`**: The fundamental core backend package implementing the RIA-based data service. It marshals tracking changes, handles client change-sets, and serializes transactions.
* **`RIAPP.DataService.EFCore/`**: The specialized extension package providing a robust translation bridge between the RIA transport layer and Entity Framework Core.

### 🏢 Demo Enterprise Application Layers (C#)
* **`Application/`**: ASP.NET Core host that exposes the data services as an HTTP API (`/api/demo`, `/api/folders`). It does not embed or launch the frontend.
* **`RIAppDemo.DAL/`**: Data Access Layer containing the EF Core context maps, database model scaffoldings, and configurations for the **AdventureWorksLT** database.
* **`RIAppDemo.BLL/`**: Business Logic Layer containing data services, domain logic domain operations, custom validation rules, and the actual query processing endpoints.
* **`Extensions.Logging.RollingFile/`**: Dedicated diagnostics module enabling safe server-side file rolling logs to trace incoming transaction sets.

## Prerequisites

Before running the project, ensure you have the following installed:
* [Node.js](https://nodejs.org) (LTS version)
* [.NET 9.0 SDK](https://microsoft.com) or later
* [Microsoft SQL Server](https://microsoft.com) (Express, LocalDB, or Standard instance)
* [SQL Server Management Studio (SSMS)](https://microsoft.com)

## Getting Started

### 1. Database Setup
1. Restore the database to your target SQL Server instance from the backup shipped with this repository: `DOCS/AdventureWorksLT.bak`.
2. Update the connection string in `Application/appsettings.json` to point at your server:

```json
{
  "ConnectionStrings": {
    "DBConnectionStringADW": "Server=YOUR_SERVER_NAME;Database=AdventureWorksLT;Trusted_Connection=True;TrustServerCertificate=True;"
  }
}
```

### 2. Start the Backend
The backend is a standalone HTTP API. From the repository root:
```bash
dotnet run --project Application
```
It listens on `https://localhost:5001` (see `Application/Properties/launchSettings.json`).

### 3. Install Client Dependencies
The frontend lives in its own workspace. Navigate to the `ClientApp` directory and restore npm dependencies:
```bash
cd ClientApp
npm install
```

### 4. Build the Framework Library
Compile the underlying `jriapp-lib` library via the Angular CLI before running the main app (it must be rebuilt after every change under `projects/jriapp-lib/`):
```bash
ng build jriapp-lib
```

### 5. Start the Frontend
Start the Angular development server:
```bash
npm start
```
Open `http://localhost:4200`. The frontend is not served or launched by the backend, so it must be started explicitly. Its development server forwards `/api` requests to the backend (see `ClientApp/proxy.conf.json`), so both processes have to be running.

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
[ SQL Server (AdventureWorksLT) ]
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
The JRIApp DB component consumes the server endpoint exposed by the RIA service layer to populate properties seamlessly. Data elements utilize specialized properties to mirror state tracking instantly:

```html
<!-- Example of structural data binding mapping on client fields -->
<input [myBindDirective]="customer.FirstName" />
<button (click)="dbContext.submitChanges()">Submit Single Transaction</button>
```

## License

This project is licensed under the [MIT License](LICENSE).
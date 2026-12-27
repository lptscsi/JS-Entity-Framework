using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using RIAppDemo.DAL.EF;
using Xunit;

namespace RIAPP.DataService.Tests;

public class PostgresModelTests
{
    private static AdventureWorksLT2012Context CreateContext()
    {
        var options = new DbContextOptionsBuilder<AdventureWorksLT2012Context>()
            .UseNpgsql("Host=localhost")
            .Options;
        return new AdventureWorksLT2012Context(options);
    }

    [Fact]
    public void DemoContextUsesPostgresTypesDefaultsAndSchema()
    {
        using var db = CreateContext();
        var model = db.Model;

        Assert.Equal("SalesLT", model.FindEntityType(typeof(Product))!.GetSchema());
        Assert.Equal("SalesLT", model.FindEntityType(typeof(Customer))!.GetSchema());
        Assert.Equal("SalesLT", model.FindEntityType(typeof(ErrorLog))!.GetSchema());

        foreach (var entityType in model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (property.ClrType == typeof(DateTime) || property.ClrType == typeof(DateTime?))
                    Assert.Equal("timestamp without time zone", property.GetColumnType());
            }
        }

        var productId = model.FindEntityType(typeof(Product))!.FindProperty(nameof(Product.ProductId))!;
        Assert.Equal(ValueGenerated.OnAdd, productId.ValueGenerated);
        Assert.Equal("integer", productId.GetColumnType());

        var product = model.FindEntityType(typeof(Product))!;
        Assert.Equal("gen_random_uuid()", product.FindProperty(nameof(Product.Rowguid))!.GetDefaultValueSql());
        Assert.Equal("CURRENT_TIMESTAMP", product.FindProperty(nameof(Product.ModifiedDate))!.GetDefaultValueSql());
        Assert.Equal("numeric(8,2)", product.FindProperty(nameof(Product.Weight))!.GetColumnType());
        Assert.Contains(product.GetIndexes(), i => i.GetDatabaseName() == "AK_Product_ProductNumber" && i.IsUnique);

        var customerColumns = model.GetEntityTypes()
            .Where(e => e.GetTableName() == "Customer")
            .SelectMany(e => e.GetProperties())
            .ToList();
        Assert.Contains(customerColumns, p => p.GetColumnName() == "FirstName" && p.GetMaxLength() == 50);
        Assert.Contains(customerColumns, p => p.GetColumnName() == "EmailAddress" && p.GetMaxLength() == 50);
        var customer = model.FindEntityType(typeof(Customer))!;
        Assert.Contains(customer.GetIndexes(), i => i.GetDatabaseName() == "AK_Customer_rowguid" && i.IsUnique);

        var detail = model.FindEntityType(typeof(SalesOrderDetail))!;
        var lineTotal = detail.FindProperty(nameof(SalesOrderDetail.LineTotal))!;
        Assert.Equal(ValueGenerated.OnAddOrUpdate, lineTotal.ValueGenerated);
        Assert.Equal("numeric(38,6)", lineTotal.GetColumnType());
        Assert.Contains("UnitPrice", lineTotal.GetComputedColumnSql());
        Assert.True(lineTotal.GetIsStored());
        Assert.Equal(ValueGenerated.OnAdd, detail.FindProperty(nameof(SalesOrderDetail.SalesOrderDetailId))!.ValueGenerated);

        var header = model.FindEntityType(typeof(SalesOrderHeader))!;
        var orderNumber = header.FindProperty(nameof(SalesOrderHeader.SalesOrderNumber))!;
        Assert.Equal(ValueGenerated.OnAddOrUpdate, orderNumber.ValueGenerated);
        Assert.Contains("SalesOrderID", orderNumber.GetComputedColumnSql());
        Assert.True(orderNumber.GetIsStored());
        var totalDue = header.FindProperty(nameof(SalesOrderHeader.TotalDue))!;
        Assert.Equal(ValueGenerated.OnAddOrUpdate, totalDue.ValueGenerated);
        Assert.Contains("SubTotal", totalDue.GetComputedColumnSql());
        Assert.True(totalDue.GetIsStored());
        Assert.Equal("true", header.FindProperty(nameof(SalesOrderHeader.OnlineOrderFlag))!.GetDefaultValueSql());
    }
}

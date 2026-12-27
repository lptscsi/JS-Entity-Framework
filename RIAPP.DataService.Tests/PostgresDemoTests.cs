using Microsoft.EntityFrameworkCore;
using Npgsql;
using RIAppDemo.DAL.EF;
using Xunit;

namespace RIAPP.DataService.Tests;

public class PostgresDemoTests
{
    private const string Variable = "JRIAPP_TEST_POSTGRES_DEMO";

    private sealed class DatabaseFactAttribute : FactAttribute
    {
        public DatabaseFactAttribute()
        {
            if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(Variable)))
                Skip = $"Set {Variable} to the seeded local jriapp-demo-db PostgreSQL database.";
        }
    }

    private static AdventureWorksLT2012Context CreateContext()
    {
        string connection = Environment.GetEnvironmentVariable(Variable);
        var config = new NpgsqlConnectionStringBuilder(connection);
        if (config.Host != "localhost" || !string.Equals(config.Database, "jriapp-demo-db", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Use the seeded local jriapp-demo-db database.");
        var options = new DbContextOptionsBuilder<AdventureWorksLT2012Context>()
            .UseNpgsql(connection)
            .Options;
        return new AdventureWorksLT2012Context(options);
    }

    [DatabaseFact]
    public async Task SeededDemoDatabaseMatchesBaselineAndGeneratedColumns()
    {
        using var db = CreateContext();
        Assert.Equal(294, await db.Product.CountAsync());
        Assert.Equal(440, await db.Customer.CountAsync());
        Assert.Equal(32, await db.SalesOrderHeader.CountAsync());
        Assert.Equal(542, await db.SalesOrderDetail.CountAsync());
        Assert.Equal(41, await db.ProductCategory.CountAsync());
        Assert.Equal(128, await db.ProductModel.CountAsync());
        Assert.Equal(762, await db.ProductDescription.CountAsync());
        Assert.Equal(450, await db.Address.CountAsync());
        Assert.Equal(449, await db.CustomerAddress.CountAsync());
        Assert.Equal(0, await db.ErrorLog.CountAsync());

        Product product = await db.Product.AsNoTracking().SingleAsync(p => p.ProductId == 879);
        Assert.Equal("All-Purpose Bike Stand", product.Name);
        Assert.Equal("ST-1401", product.ProductNumber);
        Assert.Equal(1081.0000m, product.ListPrice);
        Assert.Equal(59.4660m, product.StandardCost);
        Assert.Equal(new DateTime(2001, 1, 16), product.SellStartDate);

        Customer customer = await db.Customer.AsNoTracking().SingleAsync(c => c.CustomerId == 466);
        Assert.Equal("Janeth", customer.CustomerName.FirstName);
        Assert.Equal("Esteves", customer.CustomerName.LastName);
        Assert.Equal("1 (11) 500 555-0136", customer.CustomerName.Contact.Phone);

        SalesOrderHeader header = await db.SalesOrderHeader.AsNoTracking().SingleAsync(h => h.SalesOrderId == 71946);
        Assert.Equal("SO71946", header.SalesOrderNumber);
        Assert.Equal(43.0437m, header.TotalDue);
        var details = await db.SalesOrderDetail.AsNoTracking().Where(d => d.SalesOrderId == 71946).ToListAsync();
        Assert.Single(details);
        Assert.Equal(31.584000m, details[0].LineTotal);

        Assert.Equal(6, await db.ProductModel.CountAsync(m => m.CatalogDescription != null));
        Assert.All(await db.ProductModelProductDescription.AsNoTracking().Take(10).ToListAsync(), item => Assert.Equal(6, item.Culture.Length));
    }
}

using Microsoft.EntityFrameworkCore;
using Npgsql;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Query;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using Xunit;

namespace RIAPP.DataService.Tests;

public class PostgresTests
{
    private const string Variable = "JRIAPP_TEST_POSTGRES";

    private sealed class DatabaseFactAttribute : FactAttribute
    {
        public DatabaseFactAttribute()
        {
            if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(Variable)))
                Skip = $"Set {Variable} to a disposable local jriapp_* PostgreSQL database (not jriapp-demo-db).";
        }
    }

    private sealed class Record
    {
        public int Id { get; set; }
        [System.ComponentModel.DataAnnotations.Required]
        public string Name { get; set; }
        public DateTime? DeletedAt { get; set; }
    }

    private sealed class Context(string connection) : DbContext
    {
        protected override void OnConfiguring(DbContextOptionsBuilder options) => options.UseNpgsql(connection);
        protected override void OnModelCreating(ModelBuilder builder)
        {
            builder.Entity<Record>().HasIndex(r => r.Name).IsUnique();
            builder.Entity<Record>().Property(r => r.Id).ValueGeneratedNever();
        }
    }

    [DatabaseFact]
    public async Task SavesQueriesAndRollsBackFailedBatches()
    {
        string connection = Environment.GetEnvironmentVariable(Variable);
        var config = new NpgsqlConnectionStringBuilder(connection);
        if (config.Host != "localhost"
            || config.Database?.StartsWith("jriapp_", StringComparison.Ordinal) != true
            || string.Equals(config.Database, "jriapp-demo-db", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Use a disposable local jriapp_* database other than jriapp-demo-db.");

        using var db = new Context(connection);
        await db.Database.EnsureCreatedAsync();
        using var service = new TestService(db);
        int start = Random.Shared.Next(1, int.MaxValue - 10);
        Record Row(int offset) => new() { Id = start + offset, Name = $"batch-{start}-{offset}" };
        db.AddRange(Row(1), Row(2), Row(3));
        await service.Save();
        db.ChangeTracker.Clear();
        var rows = db.Set<Record>().Where(r => r.Id > start && r.Id <= start + 5);
        var request = new QueryRequest { pageSize = 1, pageIndex = 1, pageCount = 1 };
        request.SetDbSetInfo(QueryTests.Info(typeof(Record)));
        request.filterInfo.FilterItems.Add(new() { fieldName = "DeletedAt", kind = FilterType.Equals, values = [null] });
        request.sortInfo.SortItems.Add(new() { fieldName = "Name", sortOrder = SortOrder.DESC });
        using (new RequestCallContext(new(service, queryInfo: request)))
        {
            var query = service.PerformQuery(rows);
            string sql = query.ToQueryString();
            Assert.Contains("IS NULL", sql);
            Assert.Contains("ORDER BY", sql);
            Assert.Contains("DESC", sql);
            Assert.Contains("OFFSET", sql);
            Assert.Equal(start + 2, (await query.SingleAsync()).Id);
        }

        db.Add(Row(4));
        db.Add(new Record { Id = start + 5, Name = "" });
        await Assert.ThrowsAsync<System.ComponentModel.DataAnnotations.ValidationException>(service.Save);
        db.ChangeTracker.Clear();
        Assert.Equal(3, await rows.CountAsync());

        db.Add(Row(4));
        db.Add(new Record { Id = start + 5, Name = Row(1).Name });
        await Assert.ThrowsAsync<DbUpdateException>(service.Save);
        db.ChangeTracker.Clear();
        Assert.Equal(3, await rows.CountAsync());

        db.Add(Row(4));
        db.Update(Row(5));
        var error = await Assert.ThrowsAsync<ConcurrencyException>(service.Save);
        Assert.IsType<DbUpdateConcurrencyException>(error.InnerException);
        Assert.DoesNotContain(error.InnerException.Message, service.ClientMessage(error));
        db.ChangeTracker.Clear();
        Assert.Equal(3, await rows.CountAsync());
        await rows.ExecuteDeleteAsync();
    }
}

using Microsoft.EntityFrameworkCore;
using RIAPP.DataService.Core;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.EFCore;
using RIAPP.DataService.Utils;
using System.Text.Json;

namespace RIAPP.DataService.Tests;

internal sealed class TestService(DbContext db = null) : EFDomainService<DbContext>(CreateContainer(), db)
{
    internal Task Save() => ExecuteChangeSet();
    internal string ClientMessage(Exception error) => GetFriendlyErrorMessage(error);
    internal DesignTimeMetadata Draft(params Type[] types) => GetDesignTimeMetadata(true, [.. types]);

    private static ServiceContainer<TestService> CreateContainer()
    {
        var serializer = new Serializer();
        var converter = new ValueConverter<TestService>(serializer);
        var helper = new DataHelper<TestService>(serializer, converter);
        return new(new Provider(converter, helper), serializer);
    }

    private sealed class Provider(params object[] services) : IServiceProvider
    {
        public object GetService(Type type) => services.FirstOrDefault(type.IsInstanceOfType);
    }

    internal new sealed class Serializer : ISerializer
    {
        public object DeSerialize(string input, Type targetType) => JsonSerializer.Deserialize(input, targetType);
        public string Serialize(object obj) => JsonSerializer.Serialize(obj);
        public Task SerializeAsync<T>(T obj, Stream stream) => JsonSerializer.SerializeAsync(stream, obj);
    }
}

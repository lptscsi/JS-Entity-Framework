using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Npgsql;
using RIAppDemo.BLL.DataServices.Archive;
using System;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace RIAppDemo.Services;

public sealed class ArchiveFileRoots(IConfiguration config,IWebHostEnvironment environment,NpgsqlDataSource data)
{
    public async Task<IArchiveDocumentStore> Resolve(CancellationToken token)
    {
        await using var connection=await data.OpenConnectionAsync(token);
        var database=connection.Database;
        if(!Regex.IsMatch(database,@"\A[a-zA-Z0-9_-]+\z"))throw new InvalidOperationException("Unsupported archive database name.");
        var root=Path.Combine(environment.ContentRootPath,"App_Data","Archive",database);
        if(Regex.IsMatch(database,@"\Ajriapp_archive_demo_[0-9]+\z"))
        {
            await using var command=connection.CreateCommand();
            command.CommandText="SELECT run_id FROM public.archive_fixture WHERE ready AND target=current_database()";
            if(await command.ExecuteScalarAsync(token) is not Guid run)throw new InvalidOperationException("Fixture is not ready.");
            root=Path.Combine(root,run.ToString("D"));
        }
        else if(config["Archive:FileRoot"] is string custom)
        {
            var target=Path.GetFullPath(custom);
            var web=Path.GetFullPath(environment.WebRootPath??Path.Combine(environment.ContentRootPath,"wwwroot"));
            if(!Path.IsPathFullyQualified(custom) || target.Equals(web,StringComparison.OrdinalIgnoreCase) ||
                target.StartsWith(web+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Use an absolute directory outside static content.");
            root=Path.Combine(target,database);
        }
        return new LocalArchiveDocuments(root);
    }
}

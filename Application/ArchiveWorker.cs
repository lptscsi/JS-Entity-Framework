using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;
using RIAppDemo.BLL.DataServices.Archive;
using System;
using System.Threading;
using System.Threading.Tasks;

namespace AngularTest;

/// <summary>Runs projection jobs independently of the HTTP requests that start them.</summary>
internal sealed class ArchiveWorker(NpgsqlDataSource db, ILogger<ArchiveWorker> logger) : BackgroundService
{
    /// <summary>Drains available work, polls when idle and backs off after a database failure.</summary>
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (await ArchiveSession.Work(db, stoppingToken)) continue;
                await Task.Delay(750, stoppingToken);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Archive worker could not poll for work");
                await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
            }
        }
    }
}

using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;
using RIAPP.Messaging;
using RIAppDemo.BLL.DataServices.Archive;
using System;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace AngularTest;

/// <summary>Drains durable jobs at startup, after commits and on recovery polls.</summary>
internal sealed class ArchiveWorker(IMessageBus bus, NpgsqlDataSource db, ILogger<ArchiveWorker> logger) : BackgroundService
{
    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        RunAsync(token => ArchiveSession.Work(db, token), TimeProvider.System, stoppingToken);

    internal async Task RunAsync(Func<CancellationToken, Task<bool>> work, TimeProvider clock, CancellationToken token)
    {
        var subscription = bus.Subscribe([typeof(ArchiveWorkAvailable)], 1, BoundedChannelFullMode.DropWrite);
        Task pending = null;
        try
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    if (await work(token)) continue;
                }
                catch (Exception ex) when (!token.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "Archive worker could not poll for work");
                    await Task.Delay(TimeSpan.FromSeconds(30), clock, token);
                    continue;
                }

                // WaitAsync times out the wait only. Keep the same reader for the next poll.
                pending ??= subscription.MailboxReader.Receive();
                try
                {
                    await pending.WaitAsync(TimeSpan.FromSeconds(15), clock, token);
                    pending = null;
                }
                catch (TimeoutException) { }
            }
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        finally
        {
            subscription.Dispose();
            if (pending != null)
            {
                try { await pending; }
                catch (OperationCanceledException) { }
            }
        }
    }
}

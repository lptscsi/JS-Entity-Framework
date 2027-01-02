using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Npgsql;
using RIAppDemo.Services;
using RIAPP.Messaging;
using RIAppDemo.BLL.DataServices.Archive;
using System;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;

namespace AngularTest;

/// <summary>Drains durable jobs at startup, after commits and on recovery polls.</summary>
internal sealed class ArchiveWorker(IMessageBus bus, NpgsqlDataSource db, ILogger<ArchiveWorker> logger,
    ArchiveActivity activity=null,IConfiguration config=null,IHostEnvironment environment=null) : BackgroundService
{
    protected override Task ExecuteAsync(CancellationToken stoppingToken) =>
        RunAsync(ct => ArchiveSession.Work(db, ct, id=>activity?.Completed(id,"Repair")), TimeProvider.System, stoppingToken);

    internal async Task RunAsync(Func<CancellationToken, Task<bool>> work, TimeProvider clock, CancellationToken token)
    {
        var subscription = bus.Subscribe([typeof(ArchiveWorkAvailable)], 1, BoundedChannelFullMode.DropWrite);
        Task pending = null;
        var source="Startup";
        try
        {
            while (!token.IsCancellationRequested)
            {
                try
                {
                    activity?.Poll(source);
                    if (await work(token))
                    {
                        var delay=environment?.IsDevelopment()==true
                            ? Math.Clamp(config.GetValue<int>("Archive:BatchDelayMs"),0,5000) : 0;
                        if(delay>0)await Task.Delay(TimeSpan.FromMilliseconds(delay),clock,token);
                        continue;
                    }
                }
                catch (Exception ex) when (!token.IsCancellationRequested)
                {
                    logger.LogWarning(ex, "Archive worker could not poll for work");
                    await Task.Delay(TimeSpan.FromSeconds(30), clock, token);
                    source="Retry";
                    continue;
                }

                // WaitAsync times out the wait only. Keep the same reader for the next poll.
                pending ??= subscription.MailboxReader.Receive();
                try
                {
                    await pending.WaitAsync(TimeSpan.FromSeconds(15), clock, token);
                    pending = null;
                    source="Notification";
                }
                catch (TimeoutException) { source="Recovery poll"; }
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

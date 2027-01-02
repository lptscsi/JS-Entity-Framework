using AngularTest;
using Microsoft.Extensions.Logging.Abstractions;
using RIAPP.Messaging;
using System.Threading.Channels;
using Xunit;

namespace RIAPP.DataService.Tests;

public class ArchiveWorkerTests
{
    [Fact]
    public void ProcessActivityIsBoundedAndResetsOnRestart()
    {
        var activity=new RIAppDemo.Services.ArchiveActivity();
        activity.Poll("Notification");
        for(int i=0;i<30;i++)activity.Completed(i,"Repair");
        var state=System.Text.Json.JsonSerializer.SerializeToElement(activity.Snapshot());
        Assert.Equal(20,state.GetProperty("recent").GetArrayLength());
        Assert.Equal("Notification",state.GetProperty("source").GetString());
        var fresh=System.Text.Json.JsonSerializer.SerializeToElement(new RIAppDemo.Services.ArchiveActivity().Snapshot());
        Assert.Equal(0,fresh.GetProperty("recent").GetArrayLength());
    }

    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(5);

    // Advance only after the worker has installed the expected one-shot wait.
    internal sealed class ManualClock : TimeProvider
    {
        private readonly Channel<(TimeSpan Delay, Action Fire)> timers =
            Channel.CreateUnbounded<(TimeSpan, Action)>();

        public override ITimer CreateTimer(TimerCallback callback, object state, TimeSpan dueTime, TimeSpan period)
        {
            var timer = new OneShot(callback, state);
            timers.Writer.TryWrite((dueTime, timer.Fire));
            return timer;
        }

        public async Task<Action> Next(int seconds)
        {
            var timer = await timers.Reader.ReadAsync().AsTask().WaitAsync(Limit);
            Assert.Equal(TimeSpan.FromSeconds(seconds), timer.Delay);
            return timer.Fire;
        }

        private sealed class OneShot(TimerCallback callback, object state) : ITimer
        {
            private int done;
            public void Fire()
            {
                if (Interlocked.Exchange(ref done, 1) == 0) callback(state);
            }
            public bool Change(TimeSpan dueTime, TimeSpan period) => throw new NotSupportedException();
            public void Dispose() => Interlocked.Exchange(ref done, 1);
            public ValueTask DisposeAsync() { Dispose(); return default; }
        }
    }

    [Fact]
    public async Task RepeatedTimeoutsPreserveTheNextSignalAndShutdownUnsubscribes()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var worker = new ArchiveWorker(bus, null, NullLogger<ArchiveWorker>.Instance);
        using var stop = new CancellationTokenSource(Limit);
        var clock = new ManualClock();
        int calls = 0;
        var loop = worker.RunAsync(_ => { calls++; return Task.FromResult(false); }, clock, stop.Token);
        (await clock.Next(15))();
        (await clock.Next(15))();
        var timeout = await clock.Next(15);
        Assert.Equal(3, calls);
        await bus.Post(new ArchiveWorkAvailable());
        await clock.Next(15);
        Assert.Equal(4, calls);
        timeout();
        stop.Cancel();
        await loop.WaitAsync(Limit);
        Assert.Null(await bus.Post(new ArchiveWorkAvailable()));
    }

    [Fact]
    public async Task BurstsCoalesceAndDoNotBypassBackoff()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var worker = new ArchiveWorker(bus, null, NullLogger<ArchiveWorker>.Instance);
        using var stop = new CancellationTokenSource(Limit);
        var clock = new ManualClock();
        var notifier = new ArchiveNotifier(bus, NullLogger<ArchiveNotifier>.Instance);
        int calls = 0;
        var loop = worker.RunAsync(async token =>
        {
            if (++calls == 1) throw new IOException();
            if (calls == 2)
            {
                for (int i = 0; i < 50; i++) await notifier.NotifyAsync();
                return true;
            }
            return false;
        }, clock, stop.Token);
        var retry = await clock.Next(30);
        await notifier.NotifyAsync();
        Assert.Equal(1, calls);
        retry();
        await clock.Next(15);
        Assert.Equal(4, calls);
        stop.Cancel();
        await loop.WaitAsync(Limit);
    }

    [Fact]
    public async Task SignalDuringRecoveryIsDrainedSerially()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var worker = new ArchiveWorker(bus, null, NullLogger<ArchiveWorker>.Instance);
        using var stop = new CancellationTokenSource(Limit);
        var clock = new ManualClock();
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        int calls = 0;
        var loop = worker.RunAsync(async token =>
        {
            if (Interlocked.Increment(ref calls) == 2)
            {
                entered.SetResult();
                await release.Task.WaitAsync(token);
            }
            return false;
        }, clock, stop.Token);
        (await clock.Next(15))();
        await entered.Task.WaitAsync(Limit);
        await bus.Post(new ArchiveWorkAvailable());
        Assert.Equal(2, calls);
        release.SetResult();
        await clock.Next(15);
        Assert.Equal(3, calls);
        stop.Cancel();
        await loop.WaitAsync(Limit);
    }

    [Fact]
    public async Task ShutdownCancelsActiveWork()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var worker = new ArchiveWorker(bus, null, NullLogger<ArchiveWorker>.Instance);
        using var stop = new CancellationTokenSource(Limit);
        var loop = worker.RunAsync(async token =>
        {
            await Task.Delay(Timeout.Infinite, token);
            return false;
        }, new ManualClock(), stop.Token);
        stop.Cancel();
        await loop.WaitAsync(Limit);
        Assert.Null(await bus.Post(new ArchiveWorkAvailable()));
    }
}

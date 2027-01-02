using System.Diagnostics;
using RIAPP.Messaging.Contracts.Events;
using RIAPP.Messaging.Events;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;
using RIAPP.Messaging.Utils;
using Xunit;

namespace RIAPP.Messaging.Tests;

/// <summary>Regression checks for message delivery, shutdown and scheduler ownership.</summary>
public class MailboxReliabilityTests
{
    public sealed class BackupResult;

    private sealed class BackupCommand(IReplyChannel<BackupResult> reply) : BaseMessage, ICommand, IHasReplyChannel<BackupResult>
    {
        public IReplyChannel<BackupResult> ReplyChannel { get; } = reply;
        IReplyChannel IHasReplyChannel.GetReplyChannel() => ReplyChannel;
    }

    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(5);

    [Fact]
    public async Task ReplyErrorsAndConflictingHandlersAreReported()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var sub = bus.Subscribe(typeof(BackupCommand));
        Assert.Throws<InvalidOperationException>(() => bus.Subscribe(typeof(BackupCommand)));
        var request = bus.Ask<BackupCommand, BackupResult>(reply => new BackupCommand(reply));
        var command = Assert.IsType<BackupCommand>(await sub.MailboxReader.Receive().WaitAsync(Limit));
        var error = new IOException();
        await command.ReplyChannel.ReplyError(error);
        Assert.Same(error, await Assert.ThrowsAsync<IOException>(() => request.WaitAsync(Limit)));
    }

    [Fact]
    public async Task PriorityBreaksTiesBySequence()
    {
        using var mailbox = new Mailbox(enablePriority: true);
        var low = new BaseMessage(1);
        var first = new BaseMessage(2);
        var second = new BaseMessage(2);
        foreach (var message in new[] { low, second, first })
            await mailbox.Post(message);
        foreach (var expected in new[] { first, second, low })
            Assert.Same(expected, await mailbox.Receive().WaitAsync(Limit));
    }

    [Fact]
    public async Task RoutedMessagesShareCorrelationWithoutTracing()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var a = bus.Subscribe([typeof(IMessage)], endpointName: "a");
        using var b = bus.Subscribe([typeof(IMessage)], endpointName: "b");
        Assert.Null(await bus.Post(new BaseMessage(), "missing"));
        var id = await bus.Post(new BaseMessage());
        Assert.NotNull(id);
        foreach (var sub in new[] { a, b })
        {
            var message = await sub.MailboxReader.Receive().WaitAsync(Limit);
            Assert.Equal(id, (await message.GetCorrelationContext()).Id);
        }
    }

    [Fact]
    public async Task AgentContinuesProducerTrace()
    {
        using var listener = new ActivityListener
        {
            ShouldListenTo = source => source.Name == "RIAPP.Messaging",
            Sample = (ref ActivityCreationOptions<ActivityContext> _) =>
                ActivitySamplingResult.AllData
        };
        ActivitySource.AddActivityListener(listener);
        var handler = Substitute.For<IMessageHandler<IMessage>>();
        Activity? consumer = null;
        handler.Handle(Arg.Any<IMessage>(), Arg.Any<CancellationToken>()).Returns(_ =>
        {
            consumer = Activity.Current;
            return Task.CompletedTask;
        });
        await using var agent = new Agent(handler);
        var message = new BaseMessage();
        await agent.Post(message);
        var context = await message.GetCorrelationContext();
        agent.Start();
        await agent.Stop().WaitAsync(Limit);
        Assert.NotNull(consumer);
        Assert.Equal(ActivityKind.Consumer, consumer.Kind);
        Assert.Equal(context.Headers.GetLastValue("traceparent"), consumer.ParentId);
        Assert.True(consumer.IsStopped);
    }

    [Fact]
    public async Task InterfaceAndClassRoutesShareOnePublication()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var first = bus.Subscribe(typeof(IMessage), typeof(BaseMessage));
        using var second = bus.Subscribe(typeof(IMessage));
        var message = new BaseMessage();
        Assert.NotNull(await bus.Post(message));
        Assert.Same(message, await first.MailboxReader.Receive().WaitAsync(Limit));
        Assert.Same(message, await second.MailboxReader.Receive().WaitAsync(Limit));
        Assert.Equal(1, message.Headers.Count);
        var pending = first.MailboxReader.Receive();
        Assert.False(pending.IsCompleted);
        first.Dispose();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => pending.WaitAsync(Limit));
    }

    [Fact]
    public async Task InvalidHeadersDoNotRemoveRoute()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var sub = bus.Subscribe(typeof(IMessage));
        await Assert.ThrowsAsync<InvalidOperationException>(() => bus.Post(Substitute.For<IMessage>()));
        var valid = new BaseMessage();
        await bus.Post(valid);
        Assert.Same(valid, await sub.MailboxReader.Receive().WaitAsync(Limit));
    }

    [Fact]
    public async Task CancelledWriteDoesNotDeliverLater()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var sub = bus.Subscribe([typeof(BackupCommand)], boundedCapacity: 1);
        var first = new BackupCommand(Substitute.For<IReplyChannel<BackupResult>>());
        await bus.Post(first);
        using var source = new CancellationTokenSource();
        var blocked = bus.Ask<BackupCommand, BackupResult>(r => new BackupCommand(r), null, source.Token);
        Assert.False(blocked.IsCompleted);
        source.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => blocked.WaitAsync(Limit));
        Assert.Same(first, await sub.MailboxReader.Receive().WaitAsync(Limit));
        var next = sub.MailboxReader.Receive();
        Assert.False(next.IsCompleted);
        var request = bus.Ask<BackupCommand, BackupResult>(r => new BackupCommand(r));
        var command = Assert.IsType<BackupCommand>(await next.WaitAsync(Limit));
        var result = new BackupResult();
        await command.ReplyChannel.ReplyResult(result);
        Assert.Same(result, await request.WaitAsync(Limit));
    }

    [Fact]
    public async Task StopTimeoutAllowsEscalationWithoutPrematureStoppedEvent()
    {
        var handler = Substitute.For<IMessageHandler<IMessage>>();
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        handler.Handle(Arg.Any<IMessage>(), Arg.Any<CancellationToken>()).Returns(call =>
        {
            entered.SetResult();
            return Task.Delay(Timeout.Infinite, call.Arg<CancellationToken>());
        });
        await using var agent = new Agent(handler);
        int stopped = 0;
        agent.AgentStopped += (_, _) => Interlocked.Increment(ref stopped);
        agent.Start();
        await agent.Post(new BaseMessage());
        await entered.Task.WaitAsync(Limit);
        await agent.Stop(timeout: TimeSpan.Zero).WaitAsync(Limit);
        Assert.Equal(0, stopped);
        await Task.WhenAll(agent.Stop(), agent.Stop(true)).WaitAsync(Limit);
        Assert.Equal(1, stopped);
        handler.Received(1).OnStop();
    }

    [Fact]
    public async Task HandlerFailureIsReportedOnce()
    {
        var handler = Substitute.For<IMessageHandler<IMessage>>();
        handler.Handle(Arg.Any<IMessage>(), Arg.Any<CancellationToken>()).Returns(Task.FromException(new IOException()));
        using var agent = new Agent(handler);
        int errors = 0;
        agent.ErrorOccurred += (_, _) => Interlocked.Increment(ref errors);
        await agent.Post(new BaseMessage());
        agent.Start();
        await agent.Stop().WaitAsync(Limit);
        Assert.Equal(1, errors);
    }

    [Fact]
    public async Task SchedulerDoesNotBorrowOtherSchedulersWorkers()
    {
        using var first = new WorkStealingTaskScheduler(1, ThreadPriority.Normal);
        using var second = new WorkStealingTaskScheduler(1, ThreadPriority.BelowNormal);
        var priority = await Task.Factory.StartNew(() =>
        {
            var nested = new Task<ThreadPriority>(() => Thread.CurrentThread.Priority);
            nested.RunSynchronously(second);
            return nested.GetAwaiter().GetResult();
        }, default, TaskCreationOptions.None, first).WaitAsync(Limit);
        Assert.Equal(ThreadPriority.BelowNormal, priority);
    }

    [Fact]
    public async Task SchedulerDrainsQueuedTasksAndRejectsLateSubmissions()
    {
        var scheduler = new WorkStealingTaskScheduler(2, ThreadPriority.BelowNormal);
        var factory = new TaskFactory(scheduler);
        int completed = 0;
        var tasks = Enumerable.Range(0, 100).Select(_ => factory.StartNew(() => Interlocked.Increment(ref completed))).ToArray();
        scheduler.Dispose();
        Assert.All(tasks, task => Assert.True(task.IsCompletedSuccessfully));
        Assert.Equal(100, completed);
        await Assert.ThrowsAsync<TaskSchedulerException>(() => factory.StartNew(() => { }));
    }

    [Fact]
    public void BoundedPriorityQueueIsRejected()
    {
        Assert.Throws<ArgumentException>(() => new Mailbox(1, enablePriority: true));
    }

    [Fact]
    public async Task CompetingReadersSurviveSparseTraffic()
    {
        using var mailbox = new Mailbox();
        var pending = Enumerable.Range(0, 10).Select(_ => mailbox.Receive()).ToList();
        while (pending.Count > 0)
        {
            var message = new BaseMessage();
            await mailbox.Post(message);
            var reader = await Task.WhenAny(pending).WaitAsync(Limit);
            Assert.Same(message, await reader);
            pending.Remove(reader);
        }
    }

    [Fact]
    public async Task GracefulStopDrainsQueuedMessages()
    {
        var handler = Substitute.For<IMessageHandler<IMessage>>();
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        handler.Handle(Arg.Any<IMessage>(), Arg.Any<CancellationToken>()).Returns(_ =>
        {
            entered.TrySetResult();
            return release.Task;
        });
        using var agent = new Agent(handler);
        await agent.Post(new BaseMessage());
        await agent.Post(new BaseMessage());
        agent.Start();
        await entered.Task.WaitAsync(Limit);
        var stopping = agent.Stop();
        release.SetResult();
        await stopping.WaitAsync(Limit);
        await handler.Received(2).Handle(Arg.Any<IMessage>(), Arg.Any<CancellationToken>());
        handler.Received(1).OnStop();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task CancellationSurvivesPosting(bool busRequest)
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var sub = bus.Subscribe(typeof(BackupCommand));
        using var agent = new Agent(Substitute.For<IMessageHandler<IMessage>>());
        using var source = new CancellationTokenSource();
        var reply = busRequest
            ? await bus.PostAsk<BackupCommand, BackupResult>(r => new BackupCommand(r), null, source.Token)
            : await agent.PostAsk<BackupCommand, BackupResult>(r => new BackupCommand(r), null, source.Token);
        source.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => reply.WaitAsync(Limit));
    }

    [Fact]
    public async Task MissingCommandHandlerFailsImmediately()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            bus.Ask<BackupCommand, BackupResult>(r => new BackupCommand(r)).WaitAsync(Limit));
    }

    [Fact]
    public async Task TimeoutAppliesWhileWaitingForReply()
    {
        using var bus = new MessageBus(NullLoggerFactory.Instance);
        using var sub = bus.Subscribe(typeof(BackupCommand));
        var pending = await bus.PostAsk<BackupCommand, BackupResult>(r => new BackupCommand(r), 100);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => pending.WaitAsync(Limit));
    }
}

using RIAPP.Messaging.Events;
using RIAPP.Messaging.Diagnostics;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Агент
    /// </summary>
    public class Agent : IRequestEndpoint, IAgentWorker, IAsyncDisposable, IDisposable
    {
        private readonly IMessageHandler<IMessage> _messageHandler;
        private readonly Mailbox _mailbox;
        private readonly AgentOptions _agentOptions;

        private enum State { Created, Running, Draining, Stopping, Stopped }

        private readonly Lock _gate = new();
        private volatile State _state;
        private Task _agentTask = Task.CompletedTask;
        private readonly TaskCompletionSource _stopped = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public event EventHandler<EventArgs>? AgentStarting;
        public event EventHandler<EventArgs>? AgentStopping;
        public event EventHandler<EventArgs>? AgentStopped;
        public event EventHandler<AgentErrorArgs>? ErrorOccurred;

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="messageHandler"></param>
        /// <param name="agentOptions"></param>
        public Agent(
            IMessageHandler<IMessage> messageHandler,
            AgentOptions? agentOptions = null
            )
        {
            _agentOptions = agentOptions ?? AgentOptions.Default;
            _messageHandler = messageHandler;
            _mailbox = new Mailbox(
                boundedCapacity: _agentOptions.BoundedCapacity,
                singlerReader: false,
                singleWriter: false,
                enablePriority: _agentOptions.IsPriorityEnabled,
                cancellationToken: _agentOptions.CancellationToken
            );

            DefaultTimeout = Timeout.Infinite;
        }

        /// <summary>
        /// Возвращает true если агент активен
        /// </summary>
        public bool IsRunning => _state == State.Running && !CancellationToken.IsCancellationRequested;

        /// <summary>
        /// Возвращает timeout по умолчанию
        /// </summary>
        public int DefaultTimeout { get; set; }

        /// <summary>
        /// Возвращает токен отмены
        /// </summary>
        public CancellationToken CancellationToken => _mailbox.CancellationToken;

        /// <summary>
        /// Выполняет запуск агента
        /// </summary>
        /// <exception cref="InvalidOperationException"></exception>
        public void Start()
        {
            lock (_gate)
            {
                if (_state != State.Created)
                    throw new InvalidOperationException("An agent can only be started once.");

                _state = State.Running;
                try
                {
                    _agentTask = Task.Factory.StartNew(RunAsync, CancellationToken.None,
                        _agentOptions.TaskCreationOptions, _agentOptions.TaskScheduler).Unwrap();
                }
                catch
                {
                    _state = State.Created;
                    throw;
                }
            }
        }

        private async Task RunAsync()
        {
            try
            {
                if (CancellationToken.IsCancellationRequested)
                    return;

                AgentStarting?.Invoke(this, EventArgs.Empty);
                try
                {
                    _messageHandler.OnStart();
                    await ConsumeAsync();
                }
                finally
                {
                    _messageHandler.OnStop();
                }
            }
            catch (OperationCanceledException) when (CancellationToken.IsCancellationRequested)
            {
                // Forced shutdown interrupts the current handler.
            }
            catch (Exception ex)
            {
                OnError(ex);
            }
            finally
            {
                _mailbox.Stop(false);
                lock (_gate)
                {
                    if (_state == State.Running)
                        _state = State.Stopped;
                }
            }
        }

        private async Task ConsumeAsync()
        {
            while (!CancellationToken.IsCancellationRequested)
            {
                IMessage msg;
                try
                {
                    msg = await Receive();
                }
                catch (OperationCanceledException) when (_mailbox.Completion.IsCompleted || CancellationToken.IsCancellationRequested)
                {
                    return;
                }

                CorrelationContext correlationContext = await msg.GetCorrelationContext();
                string messageName = msg.GetType().Name;
                var activity = ActivityPropagator.StartConsumer(messageName, correlationContext);
                try
                {
                    if (msg is ILoggableMessage loggable)
                    {
                        activity?.SetTag("message.data", loggable.GetInfo());
                    }

                    await _messageHandler.Handle(msg, this.CancellationToken);
                }
                finally
                {
                    activity?.Dispose();
                }
            }
        }

        /// <summary>Drain accepted messages or interrupt processing. A timeout only limits the caller's wait.</summary>
        public async Task Stop(bool force = false, TimeSpan? timeout = null)
        {
            bool initiate;
            bool interrupt;
            Task completion;
            lock (_gate)
            {
                initiate = _state is State.Created or State.Running;
                interrupt = _state == State.Draining && force;
                if (initiate || interrupt)
                    _state = force ? State.Stopping : State.Draining;
                completion = _state == State.Stopped ? _agentTask : _stopped.Task;
            }

            if (initiate)
            {
                // Completing the writer can synchronously run OnStop on the caller's thread.
                if (timeout.HasValue)
                    _ = Task.Run(() => FinishStopAsync(force));
                else
                    _ = FinishStopAsync(force);
            }
            else if (interrupt)
            {
                _mailbox.Stop(true);
            }

            if (timeout.HasValue && await Task.WhenAny(completion, Task.Delay(timeout.Value)).ConfigureAwait(false) != completion)
                return;

            await completion.ConfigureAwait(false);
        }

        private async Task FinishStopAsync(bool force)
        {
            try
            {
                try
                {
                    AgentStopping?.Invoke(this, EventArgs.Empty);
                }
                finally
                {
                    _mailbox.Stop(force);
                    await _agentTask.ConfigureAwait(false);
                    AgentStopped?.Invoke(this, EventArgs.Empty);
                }
                _stopped.TrySetResult();
            }
            catch (Exception ex)
            {
                _stopped.TrySetException(ex);
            }
            finally
            {
                lock (_gate)
                    _state = State.Stopped;
            }
        }

        /// <inheritdoc/>
        public Task Post(IMessage message) => _mailbox.Post(message).AsTask();

        async Task IRequestEndpoint.PostRequestAsync(IMessage message, CancellationToken token)
        {
            ActivityPropagator.OnMessageSend(message);
            await _mailbox.EnqueueAsync(message, token);
        }

        /// <inheritdoc/>
        public Task<IMessage> Receive() => _mailbox.Receive();

        /// <summary>
        /// Сообщает об ошибке
        /// </summary>
        /// <param name="ex"></param>
        public void ReportError(Exception ex)
        {
            OnError(ex);
        }

        /// <summary>
        /// Реализует IDisposable
        /// </summary>
        public void Dispose()
        {
            _ = DisposeAsync();
        }

        /// <summary>
        /// Реализует IAsyncDisposable
        /// </summary>
        /// <returns></returns>
        public async ValueTask DisposeAsync()
        {
            await Stop(true).ConfigureAwait(false);
            _mailbox.Dispose();
        }

        /// <summary>
        /// Обрабатывает ошибку
        /// </summary>
        /// <param name="ex"></param>
        protected virtual void OnError(Exception ex)
        {
            ErrorOccurred?.Invoke(this, new AgentErrorArgs(ex));
        }
    }
}

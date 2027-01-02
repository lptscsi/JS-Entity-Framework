using RIAPP.Messaging.Events;
using Microsoft.Extensions.Logging;
using System.Threading.Channels;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Шина сообщений
    /// </summary>
    public class MessageBus : IMessageBus, IRequestEndpoint
    {
        #region Поля

        private readonly Lock _lock = new();
        private bool _isDisposed = false;
        private readonly CancellationToken _cancellationToken;
        private readonly CancellationTokenSource _cts;
        private readonly Dictionary<Guid, SubscriptionInfo> _subscriptions = [];
        private readonly Dictionary<Type, SubscriptionInfo[]> _routes = [];

        #endregion

        #region Свойства

        /// <summary>
        /// Логгер сервиса
        /// </summary>
        protected ILogger Log { get; }

        #endregion

        #region Конструкторы

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="cancellationToken"></param>
        public MessageBus(ILoggerFactory loggerFactory, CancellationToken cancellationToken = default)
        {
            _cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            _cancellationToken = _cts.Token;
            Log = loggerFactory.CreateLogger(nameof(MessageBus));
        }

        #endregion

        #region Внутренние (Nested) типы данных

        private sealed class SubscriptionInfo(MessageBus owner, Type[] types, string endpoint, Mailbox mailbox) : ISubscription
        {
            public Guid SubscriptionID { get; } = Guid.NewGuid();
            public Type[] MessageTypes => [.. types];
            public string EndpointName => endpoint;
            public Mailbox Mailbox => mailbox;
            public IMailboxReader<IMessage> MailboxReader => Mailbox;

            public bool Matches(Type type) => types.Any(filter => filter.IsAssignableFrom(type));

            public bool ConflictsWith(Type filter) => types.Any(existing =>
                (typeof(ICommand).IsAssignableFrom(filter) && existing.IsAssignableFrom(filter)) ||
                (typeof(ICommand).IsAssignableFrom(existing) && filter.IsAssignableFrom(existing)));

            public void Dispose()
            {
                lock (owner._lock)
                {
                    if (!owner._subscriptions.Remove(SubscriptionID))
                        return;

                    owner._routes.Clear();
                }
                Mailbox.Dispose();
            }
        }

        #endregion

        /// <summary>Take an immutable routing snapshot before invoking any asynchronous writers.</summary>
        private SubscriptionInfo[] Resolve(Type type)
        {
            lock (_lock)
            {
                ObjectDisposedException.ThrowIf(_isDisposed, this);
                if (!_routes.TryGetValue(type, out var routes))
                {
                    routes = [.. _subscriptions.Values.Where(item => item.Matches(type))];
                    _routes.Add(type, routes);
                }
                return routes;
            }
        }

        /// <inheritdoc/>
        public Task<Guid?> Post(IMessage msg, string routingKey = "*") => PublishAsync(msg, routingKey, default);

        async Task IRequestEndpoint.PostRequestAsync(IMessage message, CancellationToken token)
        {
            if (await PublishAsync(message, "*", token).ConfigureAwait(false) == null)
                throw new InvalidOperationException($"No subscriber accepted {message.GetType().Name}.");
        }

        private async Task<Guid?> PublishAsync(IMessage message, string routingKey, CancellationToken token)
        {
            var routes = Resolve(message.GetType());
            if (routingKey != "*")
                routes = [.. routes.Where(route => string.IsNullOrEmpty(route.EndpointName) || route.EndpointName == routingKey)];

            if (message is ICommand && routes.Length > 1)
                throw new InvalidOperationException($"Multiple subscriptions match command {message.GetType().Name}.");

            Guid? correlation = null;
            bool posted = false;
            foreach (var route in routes)
            {
                token.ThrowIfCancellationRequested();
                correlation ??= ActivityPropagator.OnMessageSend(message);
                try
                {
                    await route.Mailbox.EnqueueAsync(message, token);
                    posted = true;
                }
                catch (ChannelClosedException)
                {
                    // A snapshot may still contain an unsubscribed endpoint.
                    route.Dispose();
                }
                catch (OperationCanceledException) when (!token.IsCancellationRequested && route.Mailbox.CancellationToken.IsCancellationRequested)
                {
                    route.Dispose();
                }
            }

            return posted ? correlation : null;
        }

        /// <inheritdoc/>
        public ISubscription Subscribe(params Type[] messageTypes)
        {
            return Subscribe(messageTypes, boundedCapacity: null, enablePriority: false, endpointName: "");
        }

        /// <summary>
        /// Подписка на получение сообщений
        /// </summary>
        /// <param name="messageTypes"></param>
        /// <param name="boundedCapacity"></param>
        /// <param name="fullMode"></param>
        /// <param name="enablePriority"></param>
        /// <param name="endpointName"></param>
        /// <returns></returns>
        public ISubscription Subscribe(
            Type[] messageTypes,
            int? boundedCapacity = null,
            BoundedChannelFullMode fullMode = BoundedChannelFullMode.Wait,
            bool enablePriority = false,
            string endpointName = "")
        {
            ArgumentNullException.ThrowIfNull(messageTypes);
            Type[] types = [.. messageTypes.Distinct()];
            lock (_lock)
            {
                ObjectDisposedException.ThrowIf(_isDisposed, this);
                foreach (Type type in types)
                {
                    if (!typeof(IMessage).IsAssignableFrom(type))
                        throw new InvalidOperationException($"Unsupported subscription type {type}.");

                    if (_subscriptions.Values.Any(item => item.ConflictsWith(type)))
                        throw new InvalidOperationException($"Multiple subscriptions to command {type.Name} are not permitted.");
                }

                var mailbox = new Mailbox(boundedCapacity, fullMode, enablePriority: enablePriority,
                    cancellationToken: _cancellationToken);
                var subscription = new SubscriptionInfo(this, types, endpointName, mailbox);
                _subscriptions.Add(subscription.SubscriptionID, subscription);
                _routes.Clear();
                return subscription;
            }
        }

        public void Dispose()
        {
            Dispose(true);
            GC.SuppressFinalize(this);
        }

        protected virtual void Dispose(bool disposing)
        {
            if (!disposing)
                return;

            SubscriptionInfo[] subscriptions;
            lock (_lock)
            {
                if (_isDisposed)
                    return;

                _isDisposed = true;
                subscriptions = [.. _subscriptions.Values];
                _subscriptions.Clear();
                _routes.Clear();
            }

            _cts.Cancel();
            foreach (var subscription in subscriptions)
                subscription.Mailbox.Dispose();
            _cts.Dispose();
        }
    }
}

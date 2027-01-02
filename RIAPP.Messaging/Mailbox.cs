using RIAPP.Messaging.Events;
using System.Threading.Channels;

namespace RIAPP.Messaging
{
    /// <summary>
    /// Мэйлбокс
    /// </summary>
    public class Mailbox : IMailbox
    {
        #region Поля

        private readonly Channel<IMessage> _channel;
        private readonly ChannelWriter<IMessage> _writer;
        private readonly ChannelReader<IMessage> _reader;
        private readonly CancellationToken _cancellationToken;
        private readonly CancellationTokenSource _cts;
        private int _disposed;

        #endregion

        static Channel<IMessage> CreatePriorityChannel(bool singleReader, bool singleWriter)
        {

            return Channel.CreateUnboundedPrioritized(
                new UnboundedPrioritizedChannelOptions<IMessage>
                {
                    SingleReader = singleReader,
                    SingleWriter = singleWriter,
                    Comparer = Comparer<IMessage>.Create((m1, m2) =>
                    {
                        if (m1 is IHasPriority priority1 && m2 is IHasPriority priority2)
                        {
                            int cmp = priority2.Priority.CompareTo(priority1.Priority);
                            if (cmp == 0)
                            {
                                cmp = priority1.SeqNum.CompareTo(priority2.SeqNum);
                            }
                            return cmp;
                        }
                        else
                        {
                            return 0;
                        }
                    })
                });
        }

        static Channel<IMessage> CreateChannel(bool singleReader, bool singleWriter)
        {
            return Channel.CreateUnbounded<IMessage>(new UnboundedChannelOptions()
            {
                SingleReader = singleReader,
                SingleWriter = singleWriter,
                AllowSynchronousContinuations = true
            });
        }

        static Channel<IMessage> CreateBoundedChannel(bool singleReader, bool singleWriter, int capacity, BoundedChannelFullMode fullMode)
        {
            return Channel.CreateBounded<IMessage>(new BoundedChannelOptions(capacity)
            {
                SingleReader = singleReader,
                SingleWriter = singleWriter,
                AllowSynchronousContinuations = true,
                FullMode = fullMode
            });
        }

        /// <summary>
        /// Конструктор
        /// </summary>
        /// <param name="boundedCapacity"></param>
        /// <param name="fullMode"></param>
        /// <param name="singlerReader"></param>
        /// <param name="singleWriter"></param>
        /// <param name="enablePriority"></param>
        /// <param name="cancellationToken"></param>
        public Mailbox(
            int? boundedCapacity = null,
            BoundedChannelFullMode fullMode = BoundedChannelFullMode.Wait,
            bool singlerReader = false,
            bool singleWriter = false,
            bool enablePriority = false,
            CancellationToken cancellationToken = default
            )
        {
            ArgumentOutOfRangeException.ThrowIfNegative(boundedCapacity.GetValueOrDefault());
            if (enablePriority && boundedCapacity > 0)
                throw new ArgumentException("Priority queues require unbounded capacity.", nameof(boundedCapacity));

            _cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            _cancellationToken = _cts.Token;

            if (boundedCapacity == null || boundedCapacity == 0)
            {
                if (enablePriority)
                {
                    _channel = CreatePriorityChannel(singlerReader, singleWriter);
                }
                else
                {
                    _channel = CreateChannel(singlerReader, singleWriter);
                }
            }
            else
            {
                _channel = CreateBoundedChannel(singlerReader, singleWriter, boundedCapacity.Value, fullMode);
            }

            _writer = _channel.Writer;
            _reader = _channel.Reader;
        }

        /// <summary>
        /// <inheritdoc/>
        /// </summary>
        public int CurrentQueueLength
        {
            get
            {
                return _reader.CanCount ? _reader.Count : -1;
            }
        }

        /// <summary>
        /// <inheritdoc/>
        /// </summary>
        public CancellationToken CancellationToken => _cancellationToken;



        /// <summary>
        /// <inheritdoc/>
        /// </summary>
        public Task Completion => _reader.Completion;

        /// <summary>
        /// <inheritdoc/>
        /// </summary>
        /// <param name="force"></param>
        public virtual void Stop(bool force)
        {
            _writer.TryComplete();
            if (force)
            {
                _cts.Cancel();
            }
        }

        /// <summary>
        /// <inheritdoc/>
        /// </summary>
        /// <param name="msg"></param>
        /// <returns></returns>
        public async ValueTask<Guid> Post(IMessage msg)
        {
            Guid id = ActivityPropagator.OnMessageSend(msg);
            await EnqueueAsync(msg, default);
            return id;
        }

        /// <summary>
        /// <inheritdoc/>
        /// </summary>
        /// <returns></returns>
        /// <exception cref="OperationCanceledException"></exception>
        public async Task<IMessage> Receive()
        {
            _cancellationToken.ThrowIfCancellationRequested();
            try
            {
                return await _reader.ReadAsync(_cancellationToken);
            }
            catch (ChannelClosedException)
            {
                // A drained mailbox has always signalled end of input as cancellation.
                throw new OperationCanceledException(_cancellationToken);
            }
        }

        /// <summary>Queue an already traced message, cancelling a blocked write on shutdown or request expiry.</summary>
        internal async ValueTask EnqueueAsync(IMessage message, CancellationToken token)
        {
            if (!token.CanBeCanceled)
            {
                await _writer.WriteAsync(message, _cancellationToken);
                return;
            }

            using var linked = CancellationTokenSource.CreateLinkedTokenSource(token, _cancellationToken);
            await _writer.WriteAsync(message, linked.Token);
        }

        protected virtual void Dispose(bool disposing)
        {
            if (disposing && Interlocked.Exchange(ref _disposed, 1) == 0)
            {
                Stop(true);
                _cts.Dispose();
            }
        }

        public void Dispose()
        {
            Dispose(disposing: true);
            GC.SuppressFinalize(this);
        }
    }
}

using RIAPP.Messaging.Events;

namespace RIAPP.Messaging
{
    /// <summary>Keep the posting and reply stages separate under one deadline.</summary>
    internal static class Request
    {
        internal static async Task<Task<TReply>> PostAsync<TMsg, TReply>(
            Func<IReplyChannel<TReply>, TMsg> create, Func<TMsg, CancellationToken, Task> post,
            int? timeout, CancellationToken token) where TMsg : IMessage
        {
            var reply = new TaskCompletionSource<TReply>(TaskCreationOptions.RunContinuationsAsynchronously);
            var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
            try
            {
                if (timeout.HasValue)
                    deadline.CancelAfter(timeout.Value);

                var message = create(new ReplyChannel<TReply>(
                    value => reply.TrySetResult(value), error => reply.TrySetException(error)));
                try
                {
                    deadline.Token.ThrowIfCancellationRequested();
                    await post(message, deadline.Token).WaitAsync(deadline.Token).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    reply.TrySetCanceled(token);
                }
                catch (Exception ex)
                {
                    reply.TrySetException(ex);
                }

                return AwaitReplyAsync(reply, deadline, token);
            }
            catch
            {
                deadline.Dispose();
                throw;
            }
        }

        private static async Task<T> AwaitReplyAsync<T>(TaskCompletionSource<T> reply,
            CancellationTokenSource deadline, CancellationToken token)
        {
            using (deadline)
            using (deadline.Token.Register(() => reply.TrySetCanceled(token)))
                return await reply.Task.ConfigureAwait(false);
        }
    }
}

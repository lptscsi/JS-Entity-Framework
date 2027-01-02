using RIAPP.Messaging.Events;

namespace RIAPP.Messaging
{
    /// <summary>Supports cancellation while a request waits for space in a mailbox.</summary>
    public interface IRequestEndpoint
    {
        /// <summary>Post a request or fail if it cannot be delivered.</summary>
        Task PostRequestAsync(IMessage message, CancellationToken token);
    }
}

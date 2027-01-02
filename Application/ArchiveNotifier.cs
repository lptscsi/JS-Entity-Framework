using Microsoft.Extensions.Logging;
using RIAPP.Messaging;
using RIAPP.Messaging.Contracts.Events;
using RIAPP.Messaging.Events;
using RIAppDemo.BLL.DataServices.Archive;
using System;
using System.Threading.Tasks;

namespace AngularTest;

internal sealed class ArchiveWorkAvailable : BaseMessage, IEvent;

internal sealed class ArchiveNotifier(IMessageBus bus, ILogger<ArchiveNotifier> logger) : IArchiveNotifier
{
    public async Task NotifyAsync()
    {
        try
        {
            await bus.Post(new ArchiveWorkAvailable());
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Archive changes committed. Worker will recover on its next poll");
        }
    }
}

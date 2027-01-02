using System.Threading.Tasks;

namespace RIAppDemo.BLL.DataServices.Archive;

/// <summary>Signals committed work without propagating delivery failures to the writer.</summary>
public interface IArchiveNotifier
{
    Task NotifyAsync();
}

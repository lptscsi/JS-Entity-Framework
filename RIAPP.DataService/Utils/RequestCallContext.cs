using RIAPP.DataService.Core;

namespace RIAPP.DataService.Utils
{
    /// <summary>Creates an ambient request scope that restores the enclosing context on disposal.</summary>
    /// <param name="context">Request context passed through the pipeline.</param>
    public sealed class RequestCallContext(RequestContext context) : CallContext<RequestContext>(context)
    {
    }
}

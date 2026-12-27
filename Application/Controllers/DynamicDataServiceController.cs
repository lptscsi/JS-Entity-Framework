using Microsoft.AspNetCore.Mvc;
using RIAppDemo.BLL.DataServices;
using RIAppDemo.Utils;

namespace RIAppDemo.Controllers
{
    /// <summary>Controller for the runtime-defined dynamic metadata demo service.</summary>
    [Route("api/dynamic")]
    [ApiController]
    [ApiExplorerSettings(IgnoreApi = true)]
    public class DynamicDataServiceController(DynamicDataService domainService)
        : DataServiceController<DynamicDataService>(domainService)
    {
    }
}

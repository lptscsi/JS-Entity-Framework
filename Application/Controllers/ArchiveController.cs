using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using RIAppDemo.BLL.DataServices.Archive;
using RIAppDemo.Utils;
using System;
using System.Security.Cryptography;
using System.Threading.Tasks;

namespace RIAppDemo.Controllers;

[Route("api/archive-schema")]
public class ArchiveSchemaController(ArchiveSchemaService service) : DataServiceController<ArchiveSchemaService>(service);

[Route("api/archive/{navigationId:int}")]
public class ArchiveController(ArchiveService service) : DataServiceController<ArchiveService>(service), IActionFilter
{
    [HttpGet("documents/{typeId:int}/{id:int}/{documentId:guid}")]
    [ResponseCache(NoStore = true)]
    public async Task<IActionResult> Download(int typeId, int id, Guid documentId)
    {
        if (!await DomainService.HasDocument(typeId, id, documentId)) return NotFound();
        return File(RandomNumberGenerator.GetBytes(4096), "application/octet-stream", $"document-{id}.bin");
    }

    [NonAction] public void OnActionExecuting(ActionExecutingContext context)
    {
        DomainService.NavigationId = Convert.ToInt32(context.RouteData.Values["navigationId"]);
    }

    [NonAction] public void OnActionExecuted(ActionExecutedContext context)
    {
    }
}


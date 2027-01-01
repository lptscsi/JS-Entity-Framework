using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using RIAPP.DataService.Core.Types;
using RIAppDemo.BLL.DataServices.Archive;
using RIAppDemo.Utils;
using System;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Linq;
using Npgsql;

namespace RIAppDemo.Controllers;

public abstract class ArchiveEndpoint<T>(T service) : DataServiceController<T>(service), IAsyncActionFilter where T : ArchiveDomain
{
    [NonAction]
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        DomainService.Cancellation = context.HttpContext.RequestAborted;
        try
        {
            if (DomainService is ArchiveService archive)
            {
                var route = context.RouteData.Values;
                await archive.Initialize(Convert.ToInt32(route["navigationId"]),
                    Convert.ToInt32(route["historyEntity"]), Convert.ToInt32(route["historySchema"]));
                if (route.ContainsKey("historyEntity") && (archive.HistoricalEntity <= 0 ||
                    context.ActionDescriptor.RouteValues["action"] is not ("GetMetadata" or "PerformQuery" or "GetPermissions")))
                {
                    context.Result = new BadRequestObjectResult("Historical contexts are read-only.");
                    return;
                }
                if (context.ActionArguments.Values.OfType<ChangeSetRequest>().FirstOrDefault() is { } request &&
                    archive.CheckSchema(request) is { } conflict)
                {
                    context.Result = new ChunkedResult<ChangeSetResponse>(new(request) { error = conflict }, archive.Serializer);
                    return;
                }
            }
            var result = await next();
            if (result.Exception != null && !result.ExceptionHandled && Friendly(result.Exception) is IActionResult error)
            {
                result.Result = error;
                result.ExceptionHandled = true;
            }
        }
        catch (Exception ex) when (Friendly(ex) != null) { context.Result = Friendly(ex); }
    }

    private static IActionResult Friendly(Exception error) => error switch
    {
        InvalidOperationException ex => new ConflictObjectResult(new { message = ex.Message }),
        ArgumentException or FormatException or System.Text.Json.JsonException =>
            new BadRequestObjectResult(new { message = error.Message }),
        PostgresException => new BadRequestObjectResult(new { message = "Check unique names, references and revision values." }),
        _ => null
    };
}

[Route("api/archive-schema")]
public class ArchiveSchemaController(ArchiveSchemaService service) : ArchiveEndpoint<ArchiveSchemaService>(service)
{
    [HttpGet("trigram")]
    public Task<bool> Trigram() => DomainService.Trigram();

    [HttpPost("jobs/{entity:int}/{command}")]
    public Task<object> Job(int entity, string command, Guid expected) => DomainService.Job(entity, command, expected);

    [HttpGet("drafts")]
    public Task<List<ArchiveSession.Draft>> Drafts() => DomainService.Drafts();

    [HttpGet("versions/{entity:int}")]
    public async Task<object> Versions(int entity) =>
        (await DomainService.Versions(entity)).Select(v => new { v.Revision, v.Name, fields = v.Metadata });

    [HttpPost("drafts")]
    public Task<ArchiveSession.Draft> SaveDraft([FromBody] ArchiveSession.Draft draft) => DomainService.SaveDraft(draft);

    [HttpDelete("drafts/{entity:int}/{token:guid}")]
    public Task<bool> Discard(int entity, Guid token) => DomainService.Discard(entity, token);

    [HttpGet("preview/{entity:int}")]
    public Task<object> Preview(int entity) => DomainService.Preview(entity);

    [HttpPost("publish/{entity:int}")]
    public Task<object> Publish(int entity, [FromBody] ArchiveSession.Confirm confirm) => DomainService.Preview(entity, confirm);
}

[Route("api/archive/{navigationId:int}")]
[Route("api/archive/{navigationId:int}/original/{historyEntity:int}/{historySchema:int}")]
public class ArchiveController(ArchiveService service) : ArchiveEndpoint<ArchiveService>(service)
{
    [HttpGet("edges/{entity:int}/{id:int}/{change:long}")]
    public Task<List<object>> Edges(int entity, int id, long change, int after = 0) =>
        DomainService.HistoricalEdges(entity, id, change, after);

    [HttpGet("history/{entity:int}/{id:int}")]
    public Task<object> History(int entity, int id, int offset = 0) => DomainService.History(entity, id, offset);

    [HttpGet("inspect/{entity:int}")]
    public Task<List<object>> Inspect(int entity, bool deleted = false, int id = 0, int revision = 0, int after = 0, string search = "", int link = 0, int parent = 0, bool incoming = false) =>
        DomainService.Inspect(entity, deleted, id, revision, after, search, link, parent, incoming);

    [HttpPost("upgrade/{entity:int}")]
    public Task<List<ArchiveSession.Saved>> Upgrade(int entity, [FromBody] ArchiveSession.Mutation[] batch) =>
        DomainService.Upgrade(entity, batch);

    [HttpGet("documents/{typeId:int}/{id:int}/{documentId:guid}")]
    [ResponseCache(NoStore = true)]
    public async Task<IActionResult> Download(int typeId, int id, Guid documentId)
    {
        if (!await DomainService.HasDocument(typeId, id, documentId)) return NotFound();
        return File(RandomNumberGenerator.GetBytes(4096), "application/octet-stream", $"document-{id}.bin");
    }

}


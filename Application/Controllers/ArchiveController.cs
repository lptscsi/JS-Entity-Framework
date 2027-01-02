using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.DependencyInjection;
using RIAPP.DataService.Core.Types;
using RIAppDemo.BLL.DataServices.Archive;
using RIAppDemo.Utils;
using System;
using System.IO;
using RIAppDemo.Services;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Linq;
using Npgsql;

namespace RIAppDemo.Controllers;

/// <summary>Applies archive request scope and error handling to both JRIAPP and custom actions.</summary>
public abstract class ArchiveEndpoint<T>(T service) : DataServiceController<T>(service), IAsyncActionFilter where T : ArchiveDomain
{
    /// <summary>Loads route-specific metadata before binding changes and restricts historical routes to reads.</summary>
    [NonAction]
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        DomainService.Cancellation = context.HttpContext.RequestAborted;
        var persona = context.HttpContext.RequestServices.GetRequiredService<ArchivePersona>();
        var action = context.ActionDescriptor.RouteValues["action"];
        var changes = context.ActionArguments.Values.OfType<ChangeSetRequest>().FirstOrDefault();
        if (persona.Invalid || persona.Role < ArchivePersona.Required(action,DomainService is ArchiveSchemaService,changes))
        {
            context.Result = new ObjectResult(new {message="This simulated role cannot perform the requested archive action."})
                { StatusCode=403 };
            return;
        }
        try
        {
            if (DomainService is ArchiveService archive)
            {
                if (!context.ModelState.IsValid || context.HttpContext.Request.Query.Any(pair =>
                    pair.Key.ToLowerInvariant() is "id" or "parent" or "after" &&
                    (pair.Value.Count != 1 || string.IsNullOrWhiteSpace(pair.Value[0]))))
                {
                    context.Result = new BadRequestObjectResult("Invalid archive parameters. Record IDs must be UUIDv7.");
                    return;
                }
                foreach (var (name, value) in context.ActionArguments)
                    if (name is "id" or "parent" or "after" && value is Guid key)
                        ArchiveSession.RecordKey(key);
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
            if (persona.Enabled && action=="GetPermissions")
            {
                var permissions=await DomainService.ServiceGetPermissions();
                foreach(var item in permissions.items)
                {
                    var catalog=DomainService is ArchiveSchemaService;
                    var link=item.dbSetName.StartsWith("Link",StringComparison.Ordinal);
                    item.canAddRow &= persona.Role >= (catalog?ArchiveRole.Administrator:ArchiveRole.Editor);
                    item.canEditRow &= persona.Role >= (catalog?ArchiveRole.Administrator:ArchiveRole.Editor);
                    item.canDeleteRow &= persona.Role >= (catalog?ArchiveRole.Administrator:link?ArchiveRole.Editor:ArchiveRole.Archivist);
                }
                context.Result=new ChunkedResult<Permissions>(permissions,DomainService.Serializer);
                return;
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

    /// <summary>Maps known validation and conflict failures to HTTP responses while hiding PostgreSQL details.</summary>
    private static IActionResult Friendly(Exception error) => error switch
    {
        InvalidOperationException ex => new ConflictObjectResult(new { message = ex.Message }),
        ArgumentException or FormatException or System.Text.Json.JsonException =>
            new BadRequestObjectResult(new { message = error.Message }),
        PostgresException => new BadRequestObjectResult(new { message = "Check unique names, references and revision values." }),
        _ => null
    };
}

/// <summary>Exposes the static catalog and the draft lifecycle shared by all navigation contexts.</summary>
[Route("api/archive-schema")]
public class ArchiveSchemaController(ArchiveSchemaService service) : ArchiveEndpoint<ArchiveSchemaService>(service)
{
    /// <summary>Reports whether this database supports substring indexes.</summary>
    [HttpGet("diagnostics")]
    [ResponseCache(NoStore=true)]
    public async Task<IActionResult> Diagnostics(int after=0)
    {
        var services=HttpContext.RequestServices;
        if(!services.GetRequiredService<Microsoft.AspNetCore.Hosting.IWebHostEnvironment>().EnvironmentName.Equals("Development",StringComparison.OrdinalIgnoreCase))
            return NotFound();
        return Ok(new {data=await DomainService.Diagnostics(after),local=services.GetRequiredService<ArchiveActivity>().Snapshot()});
    }

    [HttpGet("trigram")]
    public Task<bool> Trigram() => DomainService.Trigram();

    /// <summary>Starts, inspects, pauses or resumes projection work for one entity.</summary>
    [HttpPost("jobs/{entity:int}/{command}")]
    public Task<object> Job(int entity, string command, Guid expected) => DomainService.Job(entity, command, expected);

    /// <summary>Lists unpublished forms with their edit tokens so editors can detect competing changes.</summary>
    [HttpGet("drafts")]
    public Task<List<ArchiveSession.Draft>> Drafts() => DomainService.Drafts();

    /// <summary>Returns published definitions in revision order, including retired field names.</summary>
    [HttpGet("versions/{entity:int}")]
    public async Task<object> Versions(int entity) =>
        (await DomainService.Versions(entity)).Select(v => new { v.Revision, v.Name, fields = v.Metadata });

    /// <summary>Saves a form without changing the metadata used by current readers.</summary>
    [HttpPost("drafts")]
    public Task<ArchiveSession.Draft> SaveDraft([FromBody] ArchiveSession.Draft draft) => DomainService.SaveDraft(draft);

    /// <summary>Removes the draft only if the caller still holds its latest edit token.</summary>
    [HttpDelete("drafts/{entity:int}/{token:guid}")]
    public Task<bool> Discard(int entity, Guid token) => DomainService.Discard(entity, token);

    /// <summary>Returns conversion counts and samples for a prepared draft that has caught up with writes.</summary>
    [HttpGet("preview/{entity:int}")]
    public Task<object> Preview(int entity) => DomainService.Preview(entity);

    /// <summary>Activates the reviewed form and its projection after verifying the preview and acknowledgement.</summary>
    [HttpPost("publish/{entity:int}")]
    public async Task<object> Publish(int entity, [FromBody] ArchiveSession.Confirm confirm)
    {
        var result=await DomainService.Preview(entity,confirm);
        HttpContext.RequestServices.GetRequiredService<ArchiveActivity>().Completed(entity,"Publication");
        return result;
    }
}

/// <summary>Serves dynamic records for a navigation context or a read-only historical definition.</summary>
[Route("api/archive/{navigationId:int}")]
[Route("api/archive/{navigationId:int}/original/{historyEntity:int}/{historySchema:int}")]
public class ArchiveController(ArchiveService service, ArchiveFileRoots roots) : ArchiveEndpoint<ArchiveService>(service)
{
    /// <summary>Continues the relationship list at the selected change using the last edge ID.</summary>
    [HttpGet("edges/{entity:int}/{id:guid}/{change:long}")]
    public Task<List<object>> Edges(int entity, Guid id, long change, int after = 0) =>
        DomainService.HistoricalEdges(entity, id, change, after);

    /// <summary>Pages record and relationship events in descending change order.</summary>
    [HttpGet("history/{entity:int}/{id:guid}")]
    public Task<object> History(int entity, Guid id, int offset = 0, long? before = null, bool lazy = false) =>
        DomainService.History(entity, id, offset, before, lazy);

    /// <summary>Lists deleted or incompatible records, or evaluates one revision against the current form.</summary>
    [HttpGet("inspect/{entity:int}")]
    public Task<List<object>> Inspect(int entity, bool deleted = false, Guid? id = null, int revision = 0, Guid? after = null, string search = "", int link = 0, Guid? parent = null, bool incoming = false) =>
        DomainService.Inspect(entity, deleted, id, revision, after, search, link, parent, incoming);

    /// <summary>Submits up to twenty distinct upgrades or restores as one transaction.</summary>
    [HttpPost("upgrade/{entity:int}")]
    public Task<List<ArchiveSession.Saved>> Upgrade(int entity, [FromBody] ArchiveSession.Mutation[] batch) =>
        DomainService.Upgrade(entity, batch);

    [HttpPost("bundle/{entity:int}")]
    [RequestSizeLimit(4096)]
    [ResponseCache(NoStore = true)]
    public async Task<IActionResult> Bundle(int entity,[FromBody] Guid[] ids)
    {
        var token=HttpContext.RequestAborted;
        var stream=await ArchiveBundle.Build(ids,id=>DomainService.Document(entity,id,0),await roots.Resolve(token),token);
        return File(stream,"application/zip","documents.zip");
    }

    [HttpGet("documents/{typeId:int}/{id:guid}")]
    [ResponseCache(NoStore = true)]
    public async Task<IActionResult> Attachment(int typeId, Guid id, int revision = 0)
    {
        var file=await DomainService.Document(typeId,id,revision);
        return file==null ? NoContent() : Ok(file);
    }

    [HttpPost("documents/{typeId:int}/{id:guid}")]
    [RequestSizeLimit(LocalArchiveDocuments.Limit)]
    public async Task<IActionResult> Upload(int typeId, Guid id, int revision, int schema, string name)
    {
        if (Request.ContentType!="application/octet-stream")return StatusCode(415);
        try
        {
            var files=await roots.Resolve(HttpContext.RequestAborted);
            return Ok(await DomainService.Attach(files,typeId,id,revision,schema,name,Request.Body));
        }
        catch(IOException) { return StatusCode(503,"Document storage unavailable."); }
    }

    [HttpGet("documents/{typeId:int}/{id:guid}/{documentId:guid}")]
    [ResponseCache(NoStore = true)]
    public async Task<IActionResult> Download(int typeId, Guid id, Guid documentId, int revision=0)
    {
        var file=await DomainService.Document(typeId,id,revision);
        if (file?.Id!=documentId)return NotFound();
        try
        {
            var store=await roots.Resolve(HttpContext.RequestAborted);
            var stream=await store.Open(file,HttpContext.RequestAborted);
            Response.Headers["X-Content-Type-Options"]="nosniff";
            Response.Headers.CacheControl="private, no-store";
            return File(stream,file.Type,file.Name);
        }
        catch(FileNotFoundException) { return NotFound("File missing."); }
        catch(DirectoryNotFoundException) { return NotFound("File root missing."); }
        catch(InvalidDataException) { return Conflict("Document integrity check failed."); }
        catch(IOException) { return StatusCode(503,"Document storage unavailable."); }
    }

}


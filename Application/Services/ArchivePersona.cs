using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using RIAPP.DataService.Core.Types;
using System;
using System.Linq;
using System.Security.Claims;

namespace RIAppDemo.Services;

public enum ArchiveRole { Reader, Editor, Archivist, Administrator }

public sealed class ArchivePersona
{
    public const string Header = "X-Archive-Persona";
    public bool Enabled { get; }
    public bool Invalid { get; }
    public ArchiveRole Role { get; } = ArchiveRole.Administrator;

    public ArchivePersona(IHttpContextAccessor accessor, IConfiguration config, IWebHostEnvironment environment)
    {
        var request = accessor.HttpContext?.Request;
        Enabled = request != null && environment.IsDevelopment() && config.GetValue<bool>("Archive:SimulateRoles")
            && (request.Path.StartsWithSegments("/api/archive") || request.Path.StartsWithSegments("/api/archive-schema"));
        if (!Enabled) return;
        string name = request.Headers[Header].FirstOrDefault() ?? "Reader";
        Invalid = request.Headers[Header].Count > 1 || !Enum.GetNames<ArchiveRole>().Contains(name);
        Role = Invalid ? ArchiveRole.Reader : Enum.Parse<ArchiveRole>(name);
    }

    public ClaimsPrincipal Principal() => new(new ClaimsIdentity(new[] {
        new Claim(ClaimTypes.Name,Role.ToString()), new Claim(ClaimTypes.Role,Role.ToString())
    },"ArchiveSimulation"));

    public static ArchiveRole Required(string action,bool catalog,ChangeSetRequest changes)
    {
        if (action=="Save")
        {
            if(catalog)return ArchiveRole.Administrator;
            if(changes?.dbSets?.Any(set=>set?.rows==null || set.dbSetName==null ||
                !set.dbSetName.StartsWith("Link",StringComparison.Ordinal) &&
                set.rows.Any(row=>row?.changeType==ChangeType.Deleted))!=false)
                return ArchiveRole.Archivist;
            return ArchiveRole.Editor;
        }
        return action switch
        {
            "PerformQuery" or "Refresh" or "GetMetadata" or "GetPermissions" or "Versions" or
            "Drafts" or "Trigram" or "Attachment" or "History" or "Edges" or "Inspect" or "Download" => ArchiveRole.Reader,
            "Bundle" => ArchiveRole.Reader,
            "Upload" => ArchiveRole.Editor,
            "Upgrade" => ArchiveRole.Archivist,
            _ => ArchiveRole.Administrator
        };
    }
}

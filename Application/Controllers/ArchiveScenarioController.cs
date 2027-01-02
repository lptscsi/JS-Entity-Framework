using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Configuration;
using Npgsql;
using System.Threading;
using System.Threading.Tasks;

namespace RIAppDemo.Controllers;

[ApiController, Route("api/archive-scenarios")]
public sealed class ArchiveScenarioController(IWebHostEnvironment environment, NpgsqlDataSource data, IConfiguration config) : ControllerBase
{
    [HttpGet("features"), ResponseCache(NoStore = true)]
    public IActionResult Features() => Ok(new {
        diagnostics = environment.IsDevelopment(),
        personas = environment.IsDevelopment() && config.GetValue<bool>("Archive:SimulateRoles"),
        inspector = environment.IsDevelopment() && config.GetValue<bool>("Archive:Inspector")
    });

    [HttpGet, ResponseCache(NoStore = true)]
    public async Task<IActionResult> Get(CancellationToken token)
    {
        if (!environment.IsDevelopment()) return NoContent();
        await using var connection = await data.OpenConnectionAsync(token);
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT to_regclass('public.archive_fixture') IS NOT NULL";
        if (await command.ExecuteScalarAsync(token) is not true) return NoContent();
        command.CommandText = """
            SELECT profile, run_id FROM public.archive_fixture
            WHERE target=current_database() AND ready
            """;
        await using var reader = await command.ExecuteReaderAsync(token);
        if (!await reader.ReadAsync(token)) return NoContent();
        var profile = reader.GetString(0);
        return Ok(new { profile, runId = reader.GetGuid(1), business = profile == "Business",
            contract = "D-2027-002", firstCase = "A-01", secondCase = "A-2027-002" });
    }
}

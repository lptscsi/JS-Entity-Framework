using Microsoft.AspNetCore.Authorization;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Marks authorization metadata that overrides inherited requirements.</summary>
    public interface IOverrideAuthorize : IAuthorizeData
    {
    }
}

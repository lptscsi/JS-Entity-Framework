using System.Security.Claims;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Supplies the principal associated with a service request.</summary>
    public interface IUserProvider
    {
        /// <summary>Identifies the principal for the current request.</summary>
        ClaimsPrincipal User { get; }
    }
}

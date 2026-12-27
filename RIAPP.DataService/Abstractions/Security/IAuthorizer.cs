using RIAPP.DataService.Core.Metadata;
using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.Security
{
    /// <summary>Evaluates method access against the active principal.</summary>
    public interface IAuthorizer
    {
        /// <summary>Provides the principal whose permissions are evaluated.</summary>
        ClaimsPrincipal User { get; }
        /// <summary>Identifies the service declaring the protected operations.</summary>
        Type ServiceType { get; }
        /// <summary>Requires the caller to have permission for every supplied method.</summary>
        /// <param name="methods">Methods whose authorization requirements apply.</param>
        /// <returns>A task that completes when all permission checks succeed.</returns>
        Task CheckUserRightsToExecute(IEnumerable<MethodInfoData> methods);
        /// <summary>Evaluates whether the caller can execute a method.</summary>
        /// <param name="method">Method whose access policy is evaluated.</param>
        /// <returns>True when the authorization policy permits execution.</returns>
        Task<bool> CanAccessMethod(MethodInfoData method);
        /// <summary>Requires the caller to have permission for a single method.</summary>
        /// <param name="method">Method whose access policy is evaluated.</param>
        /// <returns>A task that completes when the permission check succeeds.</returns>
        Task CheckUserRightsToExecute(MethodInfoData method);
    }

    /// <summary>Scopes authorization checks to a domain service.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public interface IAuthorizer<TService> : IAuthorizer
        where TService : BaseDomainService
    {

    }
}
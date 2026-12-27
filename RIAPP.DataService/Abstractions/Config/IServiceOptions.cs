using Microsoft.Extensions.DependencyInjection;
using System;
using System.Collections.Generic;
using System.Security.Claims;

namespace RIAPP.DataService.Core.Config
{
    /// <summary>Defines registrations and per-request dependencies for a domain service.</summary>
    public interface IServiceOptions
    {
        /// <summary>Resolves the current principal from the request's service provider.</summary>
        Func<IServiceProvider, ClaimsPrincipal> UserFactory { get; }

        /// <summary>Supplies additional CLR types to include in client code.</summary>
        Func<IEnumerable<Type>> ClientTypes { get; }

        /// <summary>Exposes the collection used to register service dependencies.</summary>
        IServiceCollection Services { get; }
    }
}
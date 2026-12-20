using Microsoft.Extensions.DependencyInjection;
using System;
using System.Collections.Generic;
using System.Security.Claims;

namespace RIAPP.DataService.Core.Config
{
    /// <summary>Configures dependency registration, user resolution and generated client types.</summary>
    /// <param name="services">Service registrations to extend.</param>
    public class ServiceOptions(IServiceCollection services) : IServiceOptions
    {
        /// <inheritdoc/>
        public Func<IServiceProvider, ClaimsPrincipal> UserFactory { get; set; }

        /// <inheritdoc/>
        public Func<IEnumerable<Type>> ClientTypes { get; set; }

        /// <summary>Specifies where generated clients import the jRIApp runtime.</summary>
        public string JriappImportPath { get; set; } = "jriapp-lib";

        /// <summary>Generate complex properties for the Proxy-capable jRIApp runtime.</summary>
        public bool UseComplexPropertyProxies { get; set; }

        /// <inheritdoc/>
        public IServiceCollection Services => services;
    }
}
using RIAPP.DataService.Core;
using System;

namespace Pipeline
{
    /// <summary>Composes request handlers for a specific service and context.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
    public interface IPipelineBuilder<TService, TContext>
         where TService : BaseDomainService
         where TContext : IRequestContext
    {
        /// <summary>Provides the application services used during pipeline construction.</summary>
        IServiceProvider ApplicationServices { get; }
        /// <summary>Combines registered middleware into an executable request handler.</summary>
        /// <returns>The entry point for the composed pipeline.</returns>
        RequestDelegate<TContext> Build();
        /// <summary>Creates a branch builder sharing application services.</summary>
        /// <returns>An independent builder.</returns>
        PipelineBuilder<TService, TContext> New();
        /// <summary>Appends a middleware component to the chain.</summary>
        /// <param name="component">Service component requesting the operation.</param>
        /// <returns>The builder for subsequent registrations.</returns>
        PipelineBuilder<TService, TContext> Use(Func<RequestDelegate<TContext>, RequestDelegate<TContext>> component);
    }
}
using RIAPP.DataService.Core;
using System;

namespace Pipeline.Extensions
{
    /// <summary>Registers terminal handlers for a request pipeline.</summary>
    public static class RunExtensions
    {
        /// <summary>Appends a handler that ends normal pipeline execution.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
        /// <param name="app">Pipeline builder to extend.</param>
        /// <param name="handler">Request handler to execute.</param>
        public static void Run<TService, TContext>(this IPipelineBuilder<TService, TContext> app, RequestDelegate<TContext> handler)
             where TService : BaseDomainService
             where TContext : IRequestContext
        {
            if (app == null)
            {
                throw new ArgumentNullException(nameof(app));
            }

            if (handler == null)
            {
                throw new ArgumentNullException(nameof(handler));
            }

            app.Use(_ => handler);
        }
    }
}

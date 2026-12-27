using RIAPP.DataService.Core;
using System;
using System.Threading.Tasks;

namespace Pipeline.Extensions
{
    /// <summary>Adapts inline functions to request middleware.</summary>
    public static class UseExtensions
    {
        /// <summary>Appends a function that can invoke the next stage.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
        /// <param name="app">Pipeline builder to extend.</param>
        /// <param name="middleware">Middleware to add to the pipeline.</param>
        /// <returns>The builder for subsequent registrations.</returns>
        public static IPipelineBuilder<TService, TContext> Use<TService, TContext>(this IPipelineBuilder<TService, TContext> app, Func<TContext, Func<Task>, Task> middleware)
             where TService : BaseDomainService
             where TContext : IRequestContext
        {
            return app.Use(next =>
            {
                return context =>
                {
                    Func<Task> simpleNext = () => next(context);
                    return middleware(context, simpleNext);
                };
            });
        }
    }
}

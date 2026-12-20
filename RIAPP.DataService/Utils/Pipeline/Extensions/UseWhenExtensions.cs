using RIAPP.DataService.Core;
using System;

namespace Pipeline.Extensions
{
    /// <summary>Builds conditional branches that can rejoin the main pipeline.</summary>
    public static class UseWhenExtensions
    {
        /// <summary>Runs a branch for matching requests and reconnects it to the following stage.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
        /// <param name="app">Pipeline builder to extend.</param>
        /// <param name="predicate">Condition selecting the branch for a request.</param>
        /// <param name="configuration">Delegate configuring the branch.</param>
        /// <returns>The original pipeline builder.</returns>
        public static IPipelineBuilder<TService, TContext> UseWhen<TService, TContext>(this IPipelineBuilder<TService, TContext> app, Predicate<TContext> predicate, Action<IPipelineBuilder<TService, TContext>> configuration)
             where TService : BaseDomainService
             where TContext : IRequestContext
        {
            if (app == null)
            {
                throw new ArgumentNullException(nameof(app));
            }

            if (predicate == null)
            {
                throw new ArgumentNullException(nameof(predicate));
            }

            if (configuration == null)
            {
                throw new ArgumentNullException(nameof(configuration));
            }

            // Create and configure the branch builder right away; otherwise,
            // we would end up running our branch after all the components
            // that were subsequently added to the main builder.
            PipelineBuilder<TService, TContext> branchBuilder = app.New();
            configuration(branchBuilder);

            return app.Use(main =>
            {
                // This is called only when the main application builder 
                // is built, not per request.
                branchBuilder.Run(main);
                RequestDelegate<TContext> branch = branchBuilder.Build();

                return context =>
                {
                    if (predicate(context))
                    {
                        return branch(context);
                    }
                    else
                    {
                        return main(context);
                    }
                };
            });
        }
    }
}

using Pipeline.Middleware;
using RIAPP.DataService.Core;
using System;

namespace Pipeline.Extensions
{
    /// <summary>Defines mutually exclusive branches in a request pipeline.</summary>
    public static class MapWhenExtensions
    {
        /// <summary>Holds the condition and delegate for a conditional branch.</summary>
        /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
        public class MapWhenOptions<TContext>
        {
            private Predicate<TContext> _predicate;

            /// <summary>Tests whether a request enters the branch.</summary>
            public Predicate<TContext> Predicate
            {
                get => _predicate;
                set
                {
                    if (value == null)
                    {
                        throw new ArgumentNullException(nameof(value));
                    }

                    _predicate = value;
                }
            }

            /// <summary>Processes requests selected by the condition.</summary>
            public RequestDelegate<TContext> Branch { get; set; }
        }


        /// <summary>Maps matching requests to an independent branch.</summary>
        /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
        /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
        /// <param name="app">Pipeline builder to extend.</param>
        /// <param name="predicate">Condition selecting the branch for a request.</param>
        /// <param name="configuration">Delegate configuring the branch.</param>
        /// <returns>The original pipeline builder.</returns>
        public static IPipelineBuilder<TService, TContext> MapWhen<TService, TContext>(this IPipelineBuilder<TService, TContext> app, Predicate<TContext> predicate, Action<IPipelineBuilder<TService, TContext>> configuration)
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

            // create branch
            PipelineBuilder<TService, TContext> branchBuilder = app.New();
            configuration(branchBuilder);
            RequestDelegate<TContext> branch = branchBuilder.Build();

            // put middleware in pipeline
            MapWhenOptions<TContext> options = new()
            {
                Predicate = predicate,
                Branch = branch,
            };

            return app.Use(next => new MapWhenMiddleware<TContext>(next, options).Invoke);
        }
    }
}

using System;
using System.Threading.Tasks;

namespace Pipeline
{
    /// <summary>Tests whether a request should enter a branch.</summary>
    /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
    /// <param name="ctx">Context shared by the current middleware chain.</param>
    /// <returns>True to select the branch.</returns>
    public delegate bool Predicate<TContext>(TContext ctx);

    /// <summary>Processes a request through a middleware chain.</summary>
    /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
    /// <param name="ctx">Context shared by the current middleware chain.</param>
    /// <returns>A task that completes when the configured request pipeline returns.</returns>
    public delegate Task RequestDelegate<TContext>(TContext ctx);

    /// <summary>Stores a stage and its links in the compiled request pipeline.</summary>
    /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
    public class MiddlewareComponentNode<TContext>
    {
        /// <summary>Refers to the following stage's request handler.</summary>
        public RequestDelegate<TContext> Next;
        /// <summary>Holds the compiled handler for this node.</summary>
        public RequestDelegate<TContext> Process;
        /// <summary>Composes the current stage with its continuation.</summary>
        public Func<RequestDelegate<TContext>, RequestDelegate<TContext>> Component;
    }
}

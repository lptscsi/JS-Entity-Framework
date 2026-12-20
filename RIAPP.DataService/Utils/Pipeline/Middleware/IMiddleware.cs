using System;
using System.Threading.Tasks;

namespace Pipeline.Middleware
{
    /// <summary>Defines a middleware stage that can invoke the next delegate.</summary>
    /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
    public interface IMiddleware<TContext>
    {
        /// <summary>Processes the context and optionally forwards it to the next stage.</summary>
        /// <param name="context">Request context passed through the pipeline.</param>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        Task InvokeAsync(TContext context, RequestDelegate<TContext> next);
    }

    /// <summary>Controls acquisition and release of middleware per request.</summary>
    /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
    public interface IMiddlewareFactory<TContext>
    {
        /// <summary>Obtains middleware for the current request.</summary>
        /// <param name="middlewareType">Runtime middleware type.</param>
        /// <returns>The instance to invoke.</returns>
        IMiddleware<TContext> Create(Type middlewareType);

        /// <summary>Releases a middleware instance after invocation.</summary>
        /// <param name="middleware">Middleware to add to the pipeline.</param>
        void Release(IMiddleware<TContext> middleware);
    }
}

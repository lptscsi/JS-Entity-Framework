using RIAPP.DataService.Core;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace Pipeline
{
    /// <summary>Builds middleware delegates in the order of registration.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
    /// <param name="services">Service registrations to extend.</param>
    public class PipelineBuilder<TService, TContext>(IServiceProvider services) : IPipelineBuilder<TService, TContext>
        where TService : BaseDomainService
        where TContext : IRequestContext
    {
        /// <inheritdoc/>
        public IServiceProvider ApplicationServices
        {
            get;
        } = services;

        /// <inheritdoc/>
        public PipelineBuilder<TService, TContext> New()
        {
            return new PipelineBuilder<TService, TContext>(ApplicationServices);
        }

        /// <inheritdoc/>
        public RequestDelegate<TContext> Build()
        {
            LinkedListNode<MiddlewareComponentNode<TContext>> node = _components.Last;
            while (node != null)
            {
                node.Value.Next = GetNextFunc(node);
                node.Value.Process = node.Value.Component(node.Value.Next);
                node = node.Previous;
            }

            return _components.First.Value.Process;

            // if needed to catch unhandled exceptions
            // return GetCatchError(_components.First.Value.Process);
        }

        /// <summary>Records a pipeline failure on the request context.</summary>
        /// <param name="ex">Failure reported by the operation.</param>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when the failure has been recorded.</returns>
        protected virtual async Task OnError(Exception ex, TContext ctx)
        {
            ctx.CaptureException(ex);
            ctx.AddLogItem($"Error: {ex.Message}");
            await Task.CompletedTask;
        }

        /// <summary>Selects the following component or the terminal continuation.</summary>
        /// <param name="node">Current position in the middleware chain.</param>
        /// <returns>The delegate to pass to the current stage.</returns>
        private RequestDelegate<TContext> GetNextFunc(LinkedListNode<MiddlewareComponentNode<TContext>> node)
        {
            if (node.Next == null)
            {
                // no more middleware components left in the list 
                return ctx =>
                {
                    ctx.AddLogItem("Nothing to process the request StatusCode = 404");
                    return Task.CompletedTask;
                };
            }
            else
            {
                return node.Next.Value.Process;
            }
        }

        /// <summary>Wraps a continuation to route failures to the error hook.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <returns>The guarded request delegate.</returns>
        private RequestDelegate<TContext> GetCatchError(RequestDelegate<TContext> next)
        {
            RequestDelegate<TContext> catchErrorDelegate = async ctx =>
            {
                try
                {
                    await next(ctx);
                }
                catch (Exception ex)
                {
                    await OnError(ex, ctx);
                }
            };

            return catchErrorDelegate;
        }

        /// <inheritdoc/>
        public PipelineBuilder<TService, TContext> Use(Func<RequestDelegate<TContext>, RequestDelegate<TContext>> component)
        {
            MiddlewareComponentNode<TContext> node = new()
            {
                Component = component
            };

            _components.AddLast(node);
            return this;
        }

        private readonly LinkedList<MiddlewareComponentNode<TContext>> _components = new();
    }
}

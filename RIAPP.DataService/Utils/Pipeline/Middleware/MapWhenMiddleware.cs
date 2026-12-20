using System;
using System.Threading.Tasks;
using static Pipeline.Extensions.MapWhenExtensions;

namespace Pipeline.Middleware
{
    /// <summary>Chooses between a configured branch and the next middleware.</summary>
    /// <typeparam name="TContext">Request context passed through the pipeline.</typeparam>
    public class MapWhenMiddleware<TContext>
    {
        private readonly RequestDelegate<TContext> _next;
        private readonly MapWhenOptions<TContext> _options;

        /// <summary>Binds the branch predicate and fallback delegate.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public MapWhenMiddleware(RequestDelegate<TContext> next, MapWhenOptions<TContext> options)
        {
            if (next == null)
            {
                throw new ArgumentNullException(nameof(next));
            }

            if (options == null)
            {
                throw new ArgumentNullException(nameof(options));
            }

            _next = next;
            _options = options;
        }

        /// <summary>Invokes the selected branch or continues to the next stage.</summary>
        /// <param name="context">Request context passed through the pipeline.</param>
        /// <returns>A task that completes when the selected pipeline returns.</returns>
        public async Task Invoke(TContext context)
        {
            if (context == null)
            {
                throw new ArgumentNullException(nameof(context));
            }

            if (_options.Predicate(context))
            {
                await _options.Branch(context);
            }
            else
            {
                await _next(context);
            }
        }
    }
}

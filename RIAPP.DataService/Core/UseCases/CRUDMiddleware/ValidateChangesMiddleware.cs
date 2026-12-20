using Pipeline;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using RIAPP.DataService.Utils;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.UseCases.CRUDMiddleware
{
    /// <summary>Validates new and modified rows before persistence.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class ValidateChangesMiddleware<TService>
         where TService : BaseDomainService
    {
        private readonly RequestDelegate<CRUDContext<TService>> _next;

        // The pipeline builder passes options to all middleware constructors.
        /// <summary>Connects validation to the remaining middleware.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public ValidateChangesMiddleware(RequestDelegate<CRUDContext<TService>> next, CRUDMiddlewareOptions<TService> options)
        {
            _next = next;
        }

        /// <summary>Validates rows until the first failure.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="rows">Rows to validate.</param>
        /// <returns>True if all rows passed validation.</returns>
        private async Task<bool> ValidateRows(CRUDContext<TService> ctx, ChangeSetRequest changeSet, RunTimeMetadata metadata, IEnumerable<RowInfo> rows)
        {
            TService service = ctx.Service;
            IServiceOperations<TService> serviceHelper = ctx.ServiceContainer.GetServiceOperations<TService>();

            foreach (RowInfo rowInfo in rows)
            {
                RequestContext req = CRUDContext<TService>.CreateRequestContext(service, changeSet, rowInfo);
                using (RequestCallContext callContext = new(req))
                {
                    if (!await serviceHelper.ValidateEntity(metadata, req))
                    {
                        rowInfo.invalid = rowInfo.GetChangeState().ValidationErrors;
                        return false;
                    }
                }
            }
            return true;
        }

        /// <summary>Checks inserts and updates before allowing the commit stage.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        public async Task Invoke(CRUDContext<TService> ctx)
        {
            RunTimeMetadata metadata = ctx.Service.GetMetadata();
            ChangeSetRequest changeSet = ctx.Request;

            IChangeSetGraph graph = ctx.Properties.Get<IChangeSetGraph>(CRUDContext<TService>.CHANGE_GRAPH_KEY) ?? throw new InvalidOperationException("Could not get Graph changes from properties");

            if (!await ValidateRows(ctx, changeSet, metadata, graph.InsertList))
            {
                throw new ValidationException(ErrorStrings.ERR_SVC_CHANGES_ARENOT_VALID);
            }

            if (!await ValidateRows(ctx, changeSet, metadata, graph.UpdateList))
            {
                throw new ValidationException(ErrorStrings.ERR_SVC_CHANGES_ARENOT_VALID);
            }

            await _next(ctx);
        }
    }
}

using Pipeline;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using RIAPP.DataService.Utils.Extensions;
using System;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.UseCases.CRUDMiddleware
{
    /// <summary>Persists validated rows and coordinates refresh callbacks after saving.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class CommitChangesMiddleware<TService>
         where TService : BaseDomainService
    {
        private readonly RequestDelegate<CRUDContext<TService>> _next;

        // The pipeline builder passes options to all middleware constructors.
        /// <summary>Connects persistence to the remaining middleware.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public CommitChangesMiddleware(RequestDelegate<CRUDContext<TService>> next, CRUDMiddlewareOptions<TService> options)
        {
            _next = next;
        }

        /// <summary>Runs persistence, manager and service callbacks, and response refresh.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        /// <remarks>Persistence precedes the manager and service callbacks. Post-commit hooks can contribute related subsets to the response.</remarks>
        public async Task Invoke(CRUDContext<TService> ctx)
        {
            IServiceOperationsHelper<TService> serviceHelper = ctx.ServiceContainer.GetServiceHelper();
            IDataHelper<TService> dataHelper = ctx.ServiceContainer.GetDataHelper();
            Metadata.RunTimeMetadata metadata = ctx.Service.GetMetadata();
            ChangeSetRequest changeSet = ctx.Request;
            IChangeSetGraph graph = ctx.Properties.Get<IChangeSetGraph>(CRUDContext<TService>.CHANGE_GRAPH_KEY) ?? throw new InvalidOperationException("Could not get Graph changes from properties");
            CRUDServiceMethods serviceMethods = ctx.Properties.Get<CRUDServiceMethods>(CRUDContext<TService>.CHANGE_METHODS_KEY) ?? throw new InvalidOperationException("Could not get CRUD Service methods from properties");

            RequestContext req = CRUDContext<TService>.CreateRequestContext(ctx.Service, changeSet);

            using (RequestCallContext callContext = new(req))
            {
                await serviceMethods.ExecuteChangeSet();
                await serviceHelper.AfterExecuteChangeSet(changeSet);
                await serviceMethods.AfterChangeSetExecuted();

                foreach (RowInfo rowInfo in graph.AllList)
                {
                    if (rowInfo.changeType != ChangeType.Deleted)
                    {
                        serviceHelper.UpdateRowInfoAfterUpdates(rowInfo);
                    }
                }

                SubResultList subResults = [];
                await serviceHelper.AfterChangeSetCommited(changeSet, subResults);
                await serviceMethods.AfterChangeSetCommited(subResults);

                SubsetsGenerator subsetsGenerator = new(metadata, dataHelper);
                ctx.Response.subsets = subsetsGenerator.CreateSubsets(subResults);
            }


            await _next(ctx);
        }
    }
}

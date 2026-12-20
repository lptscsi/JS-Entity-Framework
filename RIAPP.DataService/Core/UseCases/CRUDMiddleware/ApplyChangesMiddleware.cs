using Pipeline;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Resources;
using RIAPP.DataService.Utils;
using System;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core.UseCases.CRUDMiddleware
{
    /// <summary>Dispatches prepared inserts, updates and deletions to their handlers.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    public class ApplyChangesMiddleware<TService>
         where TService : BaseDomainService
    {
        private readonly RequestDelegate<CRUDContext<TService>> _next;

        // The pipeline builder passes options to all middleware constructors.
        /// <summary>Connects row processing to the next change-set stage.</summary>
        /// <param name="next">Next stage in the request pipeline.</param>
        /// <param name="options">Options supplied when the middleware is constructed.</param>
        public ApplyChangesMiddleware(RequestDelegate<CRUDContext<TService>> next, CRUDMiddlewareOptions<TService> options)
        {
            _next = next;
        }

        /// <summary>Rejects rows without usable entity or operation metadata.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        private void CheckRowInfo(RowInfo rowInfo)
        {
            DbSetInfo dbSetInfo = rowInfo.GetDbSetInfo();

            if (dbSetInfo.GetEntityType() == null)
            {
                throw new DomainServiceException(string.Format(ErrorStrings.ERR_DB_ENTITYTYPE_INVALID,
                    dbSetInfo.dbSetName));
            }

            if (rowInfo.changeType == ChangeType.None)
            {
                throw new DomainServiceException(string.Format(ErrorStrings.ERR_REC_CHANGETYPE_INVALID,
                                dbSetInfo.GetEntityType().Name, rowInfo.changeType));
            }
        }

        /// <summary>Applies a new row with relationships resolved from the change graph.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <param name="graph">Prepared parent and child dependencies.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>A task that completes when the insertion has been applied.</returns>
        private async Task Insert(CRUDContext<TService> ctx, RunTimeMetadata metadata, ChangeSetRequest changeSet, IChangeSetGraph graph, RowInfo rowInfo)
        {
            TService service = ctx.Service;
            IServiceOperations<TService> serviceHelper = ctx.ServiceContainer.GetServiceOperations<TService>();

            CheckRowInfo(rowInfo);

            using (RequestCallContext callContext = new(CRUDContext<TService>.CreateRequestContext(service, changeSet, rowInfo)))
            {
                rowInfo.SetChangeState(new EntityChangeState { ParentRows = graph.GetParents(rowInfo) });
                await serviceHelper.InsertEntity(metadata, rowInfo);
            }
        }

        /// <summary>Applies an update within the row's request scope.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>A task that completes when the update handler has returned.</returns>
        private async Task Update(CRUDContext<TService> ctx, RunTimeMetadata metadata, ChangeSetRequest changeSet, RowInfo rowInfo)
        {
            TService service = ctx.Service;
            IServiceOperations<TService> serviceHelper = ctx.ServiceContainer.GetServiceOperations<TService>();

            CheckRowInfo(rowInfo);

            using (RequestCallContext callContext = new(CRUDContext<TService>.CreateRequestContext(service, changeSet, rowInfo)))
            {
                rowInfo.SetChangeState(new EntityChangeState());
                await serviceHelper.UpdateEntity(metadata, rowInfo);
            }
        }

        /// <summary>Applies a deletion within the row's request scope.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <param name="metadata">Resolved schema for the operation.</param>
        /// <param name="changeSet">Batch of related changes submitted by the client.</param>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        /// <returns>A task that completes when the deletion handler has returned.</returns>
        private async Task Delete(CRUDContext<TService> ctx, RunTimeMetadata metadata, ChangeSetRequest changeSet, RowInfo rowInfo)
        {
            TService service = ctx.Service;
            IServiceOperations<TService> serviceHelper = ctx.ServiceContainer.GetServiceOperations<TService>();

            CheckRowInfo(rowInfo);

            using (RequestCallContext callContext = new(CRUDContext<TService>.CreateRequestContext(service, changeSet, rowInfo)))
            {
                rowInfo.SetChangeState(new EntityChangeState());
                await serviceHelper.DeleteEntity(metadata, rowInfo); ;
            }
        }

        /// <summary>Processes changes in graph order before continuing the pipeline.</summary>
        /// <param name="ctx">Context shared by the current middleware chain.</param>
        /// <returns>A task that completes when this stage and any subsequent stages it calls have finished.</returns>
        public async Task Invoke(CRUDContext<TService> ctx)
        {
            IServiceOperationsHelper<TService> serviceHelper = ctx.ServiceContainer.GetServiceHelper();
            RunTimeMetadata metadata = ctx.Service.GetMetadata();
            ChangeSetRequest changeSet = ctx.Request;

            ChangeSetGraph graph = new(ctx.Request, metadata);
            graph.Prepare();
            ctx.Properties.Add(CRUDContext<TService>.CHANGE_GRAPH_KEY, graph);

            RowInfo currentRowInfo = null;

            try
            {
                foreach (RowInfo rowInfo in graph.InsertList)
                {
                    currentRowInfo = rowInfo;
                    await Insert(ctx, metadata, changeSet, graph, rowInfo);
                }

                foreach (RowInfo rowInfo in graph.UpdateList)
                {
                    currentRowInfo = rowInfo;
                    await Update(ctx, metadata, changeSet, rowInfo);
                }

                foreach (RowInfo rowInfo in graph.DeleteList)
                {
                    currentRowInfo = rowInfo;
                    await Delete(ctx, metadata, changeSet, rowInfo);
                }
            }
            catch (Exception ex)
            {
                if (currentRowInfo != null)
                {
                    object dbEntity = currentRowInfo.GetChangeState()?.Entity;
                    currentRowInfo.SetChangeState(new EntityChangeState { Entity = dbEntity, Error = ex });
                }
                throw;
            }

            await _next(ctx);
        }
    }
}

using RIAPP.DataService.Core.CodeGen;
using RIAPP.DataService.Core.Exceptions;
using RIAPP.DataService.Core.Metadata;
using RIAPP.DataService.Core.Security;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;

#nullable enable

namespace RIAPP.DataService.Core
{
    /// <summary>Coordinates metadata, authorization and request pipelines for one domain service.</summary>
    /// <param name="serviceContainer">Dependencies for the current domain service.</param>
    public abstract class BaseDomainService(IServiceContainer serviceContainer) : IDomainService, IDataServiceComponent, IMetaDataProvider
    {
        /// <summary>Gets the principal supplied by the configured user provider.</summary>
        public ClaimsPrincipal User => ServiceContainer.GetUserProvider().User;

        /// <summary>Provides the serializer registered in the service container.</summary>
        public ISerializer Serializer => ServiceContainer.Serializer;

        /// <inheritdoc/>
        public IServiceContainer ServiceContainer => serviceContainer;

        /// <inheritdoc/>
        BaseDomainService IDataServiceComponent.DataService => this;

        /// <summary>Disable type-wide caching for services with a request-dependent schema.</summary>
        protected virtual bool ShareMetadata => true;
        public virtual string? MetadataVersion => null;
        protected virtual string[]? Capabilities => null;

        internal void CheckVersion(string? version)
        {
            if (version != null && version != MetadataVersion)
                throw new InvalidOperationException("SchemaConflict: refresh the form before continuing.");
        }

        protected internal virtual ErrorInfo DescribeError(Exception error, string message) =>
            new(message, error.GetType().Name);
        private RunTimeMetadata? _requestMetadata;

        /// <inheritdoc/>
        public RunTimeMetadata GetMetadata()
        {
            if (!ShareMetadata)
            {
                return _requestMetadata ??= MetadataHelper.InitMetadata(this, GetDesignTimeMetadata(false),
                    ServiceContainer.DataHelper, ServiceContainer.ValueConverter);
            }
            return MetadataHelper.GetInitializedMetadata(this, ServiceContainer.DataHelper, ServiceContainer.ValueConverter);
        }

        /// <inheritdoc/>
        DesignTimeMetadata IMetaDataProvider.GetDesignTimeMetadata(bool isDraft)
        {
            return GetDesignTimeMetadata(isDraft);
        }

        /// <summary>Forwards a service failure to the error hook.</summary>
        /// <param name="ex">Failure reported by the operation.</param>
        protected internal void _OnError(Exception ex)
        {
            if (ex is DummyException)
            {
                return;
            }

            OnError(ex);
        }

        #region Overridable Methods
        /// <summary>Builds the design-time schema for operation discovery or source generation.</summary>
        /// <param name="isDraft">True to request a draft schema for generation.</param>
        /// <param name="dataServiceEntityTypes">Optional subset of CLR entity types to include.</param>
        /// <returns>The model for the requested service types.</returns>
        protected abstract DesignTimeMetadata GetDesignTimeMetadata(bool isDraft, List<Type>? dataServiceEntityTypes = null);

        /// <summary>Receives the serialized changes for a tracked entity.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="changeType">Kind of mutation applied to the entity.</param>
        /// <param name="diffgram">Serialized differences for the tracked entity.</param>
        protected virtual void OnTrackChange(string dbSetName, ChangeType changeType, string diffgram)
        {
        }

        /// <summary>Provides an override point for server-side failure logging.</summary>
        /// <param name="ex">Failure reported by the operation.</param>
        protected virtual void OnError(Exception ex)
        {
        }

        /// <summary>Selects the error text returned to a caller.</summary>
        /// <param name="ex">Failure reported by the operation.</param>
        /// <returns>A client-facing description of the failure.</returns>
        protected virtual string GetFriendlyErrorMessage(Exception ex)
        {
            return ex.GetFriendlyMessage();
        }

        /// <summary>Persists the validated change set using the service's backing store.</summary>
        /// <returns>A task that completes when the backing store has accepted the changes.</returns>
        protected abstract Task ExecuteChangeSet();

        /// <summary>Runs after persistence and before the committed rows are returned.</summary>
        /// <param name="message">Batch processed by the service.</param>
        /// <returns>A task that completes when the post-execution hook has finished.</returns>
        protected virtual Task AfterExecuteChangeSet(ChangeSetRequest message)
        {
            return Task.CompletedTask;
        }

        /// <summary>Runs after commit and allows related result sets to be refreshed.</summary>
        /// <param name="message">Batch processed by the service.</param>
        /// <param name="refreshResult">Collection to receive related rows for the response.</param>
        /// <returns>A task that completes when the post-commit hook has finished.</returns>
        protected virtual Task AfterChangeSetCommited(ChangeSetRequest message, SubResultList refreshResult)
        {
            return Task.CompletedTask;
        }

        /// <summary>Builds a change record for the configured tracking hook.</summary>
        /// <param name="rowInfo">Submitted row and its operation state.</param>
        protected virtual void TrackChangesToEntity(RowInfo rowInfo)
        {
            DbSetInfo dbSetInfo = rowInfo.GetDbSetInfo();

            if (!dbSetInfo.GetIsTrackChanges())
            {
                return;
            }

            try
            {
                string[] changed = [];
                switch (rowInfo.changeType)
                {
                    case ChangeType.Updated:
                        {
                            changed = rowInfo.GetChangeState().ChangedFieldNames;
                        }
                        break;
                    default:
                        {
                            changed = [.. dbSetInfo.GetColumns().Select(f => f.name ?? throw new InvalidOperationException("Column name is missing."))];
                        }
                        break;
                }

                string[] pknames = [.. dbSetInfo.GetPKFields().Select(f => f.fieldName)];
                string diffgram = DiffGram.GetDiffGram(rowInfo.GetChangeState().OriginalEntity,
                    rowInfo.changeType == ChangeType.Deleted ? null : rowInfo.GetChangeState().Entity,
                    dbSetInfo.GetEntityType(), changed, pknames, rowInfo.changeType, dbSetInfo.dbSetName);

                OnTrackChange(dbSetInfo.dbSetName, rowInfo.changeType, diffgram);
            }
            catch (Exception ex)
            {
                _OnError(ex);
            }
        }

        #endregion

        #region DataService Data Operations

        /// <summary>Runs a named query with the default request settings.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="queryName">Name of the registered read method.</param>
        /// <returns>The result of the specified query.</returns>
        public async Task<QueryResponse> GetQueryData(string dbSetName, string queryName)
        {
            QueryRequest getInfo = new() { dbSetName = dbSetName, queryName = queryName };
            return await ServiceGetData(getInfo);
        }

        #endregion

        #region IDomainService Methods

        /// <inheritdoc/>
        public string ServiceCodeGen(CodeGenArgs args)
        {
            ICodeGenFactory codeGenfactory = ServiceContainer.CodeGenFactory;
            try
            {
                ICodeGenProvider codeGen = codeGenfactory.GetCodeGen(this, args.lang);
                return codeGen.GenerateScript(args.comment, args.isDraft);
            }
            catch (Exception ex)
            {
                _OnError(ex);
                throw;
            }
        }

        /// <inheritdoc/>
        public async Task<Permissions> ServiceGetPermissions()
        {
            try
            {
                await Task.CompletedTask;
                RunTimeMetadata metadata = GetMetadata();
                Permissions result = new() { };
                IAuthorizer authorizer = ServiceContainer.Authorizer;
                foreach (DbSetInfo dbInfo in metadata.DbSets.Values)
                {
                    DbSetPermit permissions = await authorizer.GetDbSetPermissions(metadata, dbInfo.dbSetName);
                    result.items.Add(permissions);
                }

                return result;
            }
            catch (Exception ex)
            {
                _OnError(ex);
                throw new DummyException(ex.GetFullMessage(), ex);
            }
        }

        /// <inheritdoc/>
        public MetadataResult ServiceGetMetadata()
        {
            try
            {
                RunTimeMetadata metadata = GetMetadata();
                MetadataResult result = new() { methods = metadata.MethodDescriptions,
                    metadataVersion = MetadataVersion, capabilities = Capabilities };
                result.associations.AddRange(metadata.Associations.Values);
                result.dbSets.AddRange(metadata.DbSets.Values.OrderBy(d => d.dbSetName));
                return result;
            }
            catch (Exception ex)
            {
                _OnError(ex);
                throw new DummyException(ex.GetFullMessage(), ex);
            }
        }

        /// <summary>Processes a client query through the configured pipeline.</summary>
        /// <param name="message">Set, query, parameters and paging options.</param>
        /// <returns>The query response including any reported failure.</returns>
        public async Task<QueryResponse> ServiceGetData(QueryRequest message)
        {
            IQueryOperationsUseCaseFactory factory = ServiceContainer.QueryOperationsUseCaseFactory;
            IQueryOperationsUseCase uc = factory.Create(this, (err) => { _OnError(err); return GetFriendlyErrorMessage(err); });
            IResponsePresenter<QueryResponse, QueryResponse> output = ServiceContainer.GetRequiredService<IResponsePresenter<QueryResponse, QueryResponse>>();

            bool res = await uc.Handle(message, output);

            return output.Response;
        }

        /// <inheritdoc/>
        public async Task<ChangeSetResponse> ServiceApplyChangeSet(ChangeSetRequest changeSet)
        {
            ICRUDOperationsUseCaseFactory factory = ServiceContainer.CRUDOperationsUseCaseFactory;
            CRUDServiceMethods serviceMethods = new(
                (err) => { _OnError(err); return GetFriendlyErrorMessage(err); },
                (row) => TrackChangesToEntity(row),
                async () =>
                {
                    await ExecuteChangeSet();
                },
                async () =>
                {
                    await AfterExecuteChangeSet(changeSet);
                },
                async (subResults) =>
                {
                    await AfterChangeSetCommited(changeSet, subResults);
                });

            ICRUDOperationsUseCase uc = factory.Create(this, serviceMethods);

            IResponsePresenter<ChangeSetResponse, ChangeSetResponse> output = ServiceContainer.GetRequiredService<IResponsePresenter<ChangeSetResponse, ChangeSetResponse>>();

            bool res = await uc.Handle(changeSet, output);

            return output.Response;
        }

        /// <summary>Reloads a client row using the registered refresh handler.</summary>
        /// <param name="message">Set and row key to reload.</param>
        /// <returns>The refreshed row or reported failure.</returns>
        public async Task<RefreshResponse> ServiceRefreshRow(RefreshRequest message)
        {
            IRefreshOperationsUseCaseFactory factory = ServiceContainer.RefreshOperationsUseCaseFactory;
            IRefreshOperationsUseCase uc = factory.Create(this, (err) => { _OnError(err); return GetFriendlyErrorMessage(err); });
            IResponsePresenter<RefreshResponse, RefreshResponse> output = ServiceContainer.GetRequiredService<IResponsePresenter<RefreshResponse, RefreshResponse>>();

            bool res = await uc.Handle(message, output);

            return output.Response;
        }

        /// <summary>Dispatches a client invocation to its registered method.</summary>
        /// <param name="message">Name and arguments of the exposed method.</param>
        /// <returns>The response containing the invocation result or error.</returns>
        public async Task<InvokeResponse> ServiceInvokeMethod(InvokeRequest message)
        {
            IInvokeOperationsUseCaseFactory factory = ServiceContainer.InvokeOperationsUseCaseFactory;
            IInvokeOperationsUseCase uc = factory.Create(this, (err) => { _OnError(err); return GetFriendlyErrorMessage(err); });
            IResponsePresenter<InvokeResponse, InvokeResponse> output = ServiceContainer.GetRequiredService<IResponsePresenter<InvokeResponse, InvokeResponse>>();

            bool res = await uc.Handle(message, output);

            return output.Response;
        }
        #endregion

        #region IDisposable Members

        /// <summary>Allows derived services to release resources they own.</summary>
        /// <param name="isDisposing">True for explicit disposal of managed resources.</param>
        protected virtual void Dispose(bool isDisposing)
        {

        }

        /// <summary>Releases resources owned by this service.</summary>
        void IDisposable.Dispose()
        {
            Dispose(true);
        }

        #endregion
    }
}

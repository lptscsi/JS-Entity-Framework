using Pipeline;
using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Core.UseCases.CRUDMiddleware;
using System;
using System.Reflection;
using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Coordinates authorization, application, validation and commit for a batch.</summary>
    /// <typeparam name="TService">Domain service type owning the operation.</typeparam>
    /// <param name="service">Domain service handling the request.</param>
    /// <param name="serviceMethods">Callbacks supplied by the domain service.</param>
    /// <param name="pipeline">Configured middleware chain for this operation.</param>
    public class CRUDOperationsUseCase<TService>(BaseDomainService service,
        CRUDServiceMethods serviceMethods,
        RequestDelegate<CRUDContext<TService>> pipeline) : ICRUDOperationsUseCase<TService>
         where TService : BaseDomainService
    {
        private readonly IServiceContainer<TService> _serviceContainer = (IServiceContainer<TService>)service.ServiceContainer;
        private readonly BaseDomainService _service = service;
        private readonly CRUDServiceMethods _serviceMethods = serviceMethods;
        private readonly RequestDelegate<CRUDContext<TService>> _pipeline = pipeline;

        /// <inheritdoc/>
        public async Task<bool> Handle(ChangeSetRequest message, IOutputPort<ChangeSetResponse> outputPort)
        {
            ChangeSetResponse response = new(message);

            try
            {
                _service.CheckVersion(message.metadataVersion);
                CRUDContext<TService> context = new(message, response, (TService)_service, _serviceContainer);
                context.Properties.Add(CRUDContext<TService>.CHANGE_METHODS_KEY, _serviceMethods);

                await _pipeline(context);
            }
            catch (Exception ex)
            {
                if (ex is TargetInvocationException)
                {
                    ex = ex.InnerException;
                }

                string err = _serviceMethods.OnError(ex);
                response.error = _service.DescribeError(ex, err);
            }

            outputPort.Handle(response);

            return response.error == null;
        }
    }
}

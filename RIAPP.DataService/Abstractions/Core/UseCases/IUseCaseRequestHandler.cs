using System.Threading.Tasks;

namespace RIAPP.DataService.Core
{
    /// <summary>Executes a request and delivers its response through an output port.</summary>
    /// <typeparam name="TUseCaseRequest">Request accepted by the handler.</typeparam>
    /// <typeparam name="TUseCaseResponse">Type delivered to the output port.</typeparam>
    public interface IUseCaseRequestHandler<in TUseCaseRequest, out TUseCaseResponse> where TUseCaseRequest : IUseCaseRequest<TUseCaseResponse>
    {
        /// <summary>Processes a request and forwards its response.</summary>
        /// <param name="message">Request being processed.</param>
        /// <param name="outputPort">Destination for the response.</param>
        /// <returns>The completion status reported by this use case.</returns>
        Task<bool> Handle(TUseCaseRequest message, IOutputPort<TUseCaseResponse> outputPort);
    }
}

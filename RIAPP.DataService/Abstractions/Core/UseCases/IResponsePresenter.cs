

namespace RIAPP.DataService.Core
{
    /// <summary>Stores the response delivered through an output port.</summary>
    /// <typeparam name="TUseCaseResponse">Type delivered to the output port.</typeparam>
    /// <typeparam name="TResponse">Response type stored by the presenter.</typeparam>
    public interface IResponsePresenter<in TUseCaseResponse, out TResponse> : IOutputPort<TUseCaseResponse>
    {
        /// <summary>Provides the response received from the use case.</summary>
        TResponse Response
        {
            get;
        }
    }
}

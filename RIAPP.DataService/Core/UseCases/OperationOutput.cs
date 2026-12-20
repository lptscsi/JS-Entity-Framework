namespace RIAPP.DataService.Core
{
    /// <summary>Receives the completed use-case response for the calling service.</summary>
    /// <typeparam name="TUseCaseResponse">Type delivered to the output port.</typeparam>
    /// <typeparam name="TResponse">Response type stored by the presenter.</typeparam>
    public class OperationOutput<TUseCaseResponse, TResponse> : IResponsePresenter<TUseCaseResponse, TResponse>
        where TUseCaseResponse : TResponse
    {
        /// <inheritdoc/>
        public TResponse Response
        {
            get;
            private set;
        }

        /// <inheritdoc/>
        public void Handle(TUseCaseResponse response)
        {
            Response = response;
        }
    }
}

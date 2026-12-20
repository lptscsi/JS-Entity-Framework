namespace RIAPP.DataService.Core
{
    /// <summary>Receives the response produced by a use case.</summary>
    /// <typeparam name="TUseCaseResponse">Type delivered to the output port.</typeparam>
    public interface IOutputPort<in TUseCaseResponse>
    {
        /// <summary>Delivers a completed response to the presenter.</summary>
        /// <param name="response">Completed response to publish.</param>
        void Handle(TUseCaseResponse response);
    }
}

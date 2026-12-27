

namespace RIAPP.DataService.Core
{
    /// <summary>Associates a request with its response type.</summary>
    /// <typeparam name="TUseCaseResponse">Type delivered to the output port.</typeparam>
    public interface IUseCaseRequest<out TUseCaseResponse> { }
}

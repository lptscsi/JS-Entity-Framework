namespace RIAPP.DataService.Core.Types
{
    /// <summary>Requests a call to a registered service method.</summary>
    public class InvokeRequest : IUseCaseRequest<InvokeResponse>
    {
        /// <summary>Identifies the method to call.</summary>
        public string methodName { get; set; }

        /// <summary>Contains serialized arguments indexed by parameter name.</summary>
        public MethodParameters paramInfo { get; set; } = new MethodParameters();
    }
}
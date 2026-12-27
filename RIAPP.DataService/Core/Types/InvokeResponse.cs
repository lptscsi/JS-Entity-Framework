#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Carries the outcome of a method invocation.</summary>
    public class InvokeResponse
    {
        /// <summary>Holds the value returned by the invoked method.</summary>
        public object? result { get; set; }


        /// <summary>Describes an invocation failure, or is null on success.</summary>
        public ErrorInfo? error { get; set; }
    }
}
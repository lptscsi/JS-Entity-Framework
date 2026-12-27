#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Returns the result of reloading a row.</summary>
    public class RefreshResponse
    {
        /// <summary>Identifies the refreshed set.</summary>
        public required string dbSetName { get; set; }

        /// <summary>Provides the submitted row with its refreshed values.</summary>
        public required RowInfo rowInfo { get; set; }

        /// <summary>Reports a refresh failure, or is null on success.</summary>
        public ErrorInfo? error { get; set; }
    }
}
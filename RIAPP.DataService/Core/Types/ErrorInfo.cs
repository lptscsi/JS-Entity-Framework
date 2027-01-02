namespace RIAPP.DataService.Core.Types
{
    /// <summary>Reports a service failure to the client.</summary>
    /// <param name="message">Description suitable for the caller.</param>
    /// <param name="name">Name of the reported error type.</param>
    public class ErrorInfo(string message, string name)
    {
        /// <summary>Creates an error with no message or type name.</summary>
        public ErrorInfo() :
            this(null, null)
        {
        }

        /// <summary>Provides the client-facing description of the failure.</summary>
        public string message { get; set; } = message;

        /// <summary>Identifies the reported error type.</summary>
        public string name { get; set; } = name;
        public string code { get; set; }
        public string set { get; set; }
        public string rowKey { get; set; }
        public string fieldPath { get; set; }
        public int? revision { get; set; }
    }
}

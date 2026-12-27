using System;

namespace Pipeline
{
    /// <summary>Defines request-scoped services and failure reporting for middleware.</summary>
    public interface IRequestContext
    {
        /// <summary>Records a processing exception for later propagation.</summary>
        /// <param name="ex">Failure reported by the operation.</param>
        void CaptureException(Exception ex);
        /// <summary>Adds a diagnostic entry to the current request.</summary>
        /// <param name="str">Text to process.</param>
        void AddLogItem(string str);
        /// <summary>Resolves dependencies for this request.</summary>
        IServiceProvider RequestServices { get; }
    }
}

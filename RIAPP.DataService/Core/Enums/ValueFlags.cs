using System;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Combines flags describing which field values accompany a change.</summary>
    /// <remarks>Combine flags to distinguish values supplied by the client from values refreshed by the server.</remarks>
    [Flags]
    public enum ValueFlags : int
    {
        /// <summary>No value flags are set.</summary>
        None = 0,

        /// <summary>The client supplied a changed value.</summary>
        Changed = 1,

        /// <summary>The request carries the original field value.</summary>
        Setted = 2,

        /// <summary>The server refreshed the value in the response.</summary>
        Refreshed = 4
    }
}

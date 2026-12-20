using System;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Classifies a registered service operation.</summary>
    [Flags]
    public enum MethodType
    {
        /// <summary>No operation type has been assigned.</summary>
        None = 0,

        /// <summary>Read rows from a set.</summary>
        Query = 1,

        /// <summary>Invoke an exposed method directly.</summary>
        Invoke = 2,

        /// <summary>Create a row.</summary>
        Insert = 4,

        /// <summary>Modify an existing row.</summary>
        Update = 8,

        /// <summary>Remove a row.</summary>
        Delete = 16,

        /// <summary>Check a model for validation errors.</summary>
        Validate = 32,

        /// <summary>Reload one row.</summary>
        Refresh = 64
    }
}

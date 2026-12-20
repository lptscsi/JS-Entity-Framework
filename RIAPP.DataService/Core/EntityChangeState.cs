using RIAPP.DataService.Core.Types;
using System;

namespace RIAPP.DataService.Core
{
    /// <summary>Tracks per-row state between change application, validation and persistence.</summary>
    public class EntityChangeState
    {
        /// <summary>Initializes the state used to process a submitted row.</summary>
        public EntityChangeState()
        {
            ChangedFieldNames = new string[0];
            ParentRows = new ParentChildNode[0];
        }

        /// <summary>Holds the entity being inserted, updated or removed.</summary>
        public object Entity { get; set; }

        /// <summary>Stores the original entity for comparisons during updates.</summary>
        public object OriginalEntity { get; set; }

        /// <summary>Captures the failure associated with this row.</summary>
        public Exception Error { get; set; }

        /// <summary>Collects field and model validation failures.</summary>
        public ValidationErrorInfo[] ValidationErrors { get; set; }

        /// <summary>Lists submitted parents used to populate relationships.</summary>
        public ParentChildNode[] ParentRows { get; set; }


        /// <summary>Lists fields identified as modified during validation.</summary>
        public string[] ChangedFieldNames { get; set; }
    }
}
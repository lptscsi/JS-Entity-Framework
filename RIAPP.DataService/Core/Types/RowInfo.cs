using System.Text.Json.Serialization;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Tracks a submitted mutation and its server-side processing state.</summary>
    public class RowInfo
    {
        /// <summary>Contains current and original field representations.</summary>
        public ValuesList values { get; set; } = [];

        /// <summary>Selects the operation to perform on this row.</summary>
        [JsonConverter(typeof(JsonStringEnumConverter))]
        public ChangeType changeType { get; set; } = ChangeType.None;

        /// <summary>Identifies the row after persistence, including any generated key.</summary>
        public string? serverKey { get; set; } = null;

        /// <summary>Identifies the row within the submitted set before persistence.</summary>
        public string clientKey { get; set; } = "";

        /// <summary>Describes an operation failure for this row.</summary>
        public string? error { get; set; }

        /// <summary>Reports validation failures for the submitted values.</summary>
        public ValidationErrorInfo[]? invalid { get; set; } = null;

#pragma warning disable IDE1006 // Naming Styles
        /// <summary>Links the row to its resolved field definitions.</summary>
        internal DbSetInfo? _dbSetInfo { get; set; } = null;
#pragma warning restore IDE1006 // Naming Styles

#pragma warning disable IDE1006 // Naming Styles
        /// <summary>Retains the entities and associations used during processing.</summary>
        internal EntityChangeState? _changeState { get; set; } = null;
#pragma warning restore IDE1006 // Naming Styles
    }
}
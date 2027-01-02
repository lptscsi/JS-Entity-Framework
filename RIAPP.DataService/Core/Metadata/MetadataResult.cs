using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;

namespace RIAPP.DataService.Core.Metadata
{

    /// <summary>Holds the schema and methods returned by a metadata request.</summary>
    public class MetadataResult
    {
        /// <summary>Initializes the client metadata collections and server time offset.</summary>
        public MetadataResult()
        {
            serverTimezone = DateTimeHelper.GetTimezoneOffset();
        }


        /// <summary>Lists the sets available to the client.</summary>
        public DbSetInfoList dbSets { get; set; } = [];


        /// <summary>Describes client-visible relationships and key mappings.</summary>
        public AssocList associations { get; set; } = [];


        /// <summary>Lists the exposed queries and invocable methods.</summary>
        public MethodsList methods { get; set; } = [];


        /// <summary>Gives the server time zone offset in minutes.</summary>
        public int serverTimezone { get; set; }
        public string metadataVersion { get; set; }
        public string[] capabilities { get; set; }
    }
}

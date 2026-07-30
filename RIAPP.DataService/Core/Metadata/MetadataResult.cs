using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;

namespace RIAPP.DataService.Core.Metadata
{

    /// <summary>
    /// DTO с метаданными, которое отсылается на сторону клиента
    /// </summary>
    public class MetadataResult
    {
        /// <summary>
        /// Конструктор
        /// </summary>
        public MetadataResult()
        {
            serverTimezone = DateTimeHelper.GetTimezoneOffset();
        }


        public DbSetInfoList dbSets { get; set; } = [];


        public AssocList associations { get; set; } = [];


        public MethodsList methods { get; set; } = [];


        public int serverTimezone { get; set; }
    }
}
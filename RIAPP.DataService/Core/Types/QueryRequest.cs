namespace RIAPP.DataService.Core.Types
{
    /// <summary>Describes the query, filters, ordering and page range requested by a client.</summary>
    public class QueryRequest : IUseCaseRequest<QueryResponse>
    {
        public string metadataVersion { get; set; }
        public QueryPage page { get; set; }
        public System.Text.Json.JsonElement? extensions { get; set; }

        /// <summary>Selects the set that declares the query.</summary>
        public string dbSetName { get; set; }

        /// <summary>Selects a registered read method.</summary>
        public string queryName { get; set; }

        /// <summary>Specifies restrictions applied before counting and paging.</summary>
        public FilterInfo filterInfo { get; set; } = new FilterInfo();

        /// <summary>Specifies sort fields in priority order.</summary>
        public SortInfo sortInfo { get; set; } = new SortInfo();

        /// <summary>Supplies named arguments to the read method.</summary>
        public MethodParameters paramInfo { get; set; } = new MethodParameters();

        /// <summary>Gives the zero-based starting page, with negative values bypassing paging.</summary>
        public int pageIndex { get; set; }

        /// <summary>Specifies the number of rows per page.</summary>
        public int pageSize { get; set; }

        /// <summary>Specifies how many consecutive pages to request.</summary>
        public int pageCount { get; set; }

        /// <summary>Requests the filtered row count when the handler supports it.</summary>
        public bool isIncludeTotalCount { get; set; }

        /// <summary>Caches the resolved set for the active query.</summary>
        internal DbSetInfo _dbSetInfo { get; set; }
    }
}

using System.Collections.Generic;

#nullable enable

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Carries a projected page and its column definitions.</summary>
    public class QueryResponse
    {
        /// <summary>Describes the positions in each row's value array.</summary>
        public required IEnumerable<Column> columns { get; set; }

        /// <summary>Provides the serialized rows in query order.</summary>
        public required IEnumerable<Row> rows { get; set; }

        /// <summary>Echoes the requested starting page.</summary>
        public int? pageIndex { get; set; }

        /// <summary>Echoes the requested number of pages.</summary>
        public int? pageCount { get; set; }

        /// <summary>Identifies the entity set that supplied the rows.</summary>
        public required string dbSetName { get; set; }

        /// <summary>Reports the filtered count before paging, or null if unavailable.</summary>
        public int? totalCount { get; set; }

        /// <summary>Carries optional application-specific query details.</summary>
        public object? extraInfo { get; set; }
        public PageBoundaries? page { get; set; }
        public object? extensions { get; set; }

        /// <summary>Reports the query failure, or is null on success.</summary>
        public ErrorInfo? error { get; set; }

        /// <summary>Carries related sets returned alongside the main rows.</summary>
        public IEnumerable<Subset>? subsets { get; set; }
    }
}

using System;
using System.Collections.Concurrent;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>
    /// Кэш для хранения метаданных
    /// </summary>
    public class MetadataCache : ConcurrentDictionary<Type, RunTimeMetadata>
    {
    }
}
using System;
using System.Collections.Concurrent;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Stores initialized metadata by domain service type.</summary>
    public class MetadataCache : ConcurrentDictionary<Type, RunTimeMetadata>
    {
    }
}
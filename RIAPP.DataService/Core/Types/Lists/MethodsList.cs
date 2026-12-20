using RIAPP.DataService.Core.Metadata;
using System.Collections.Generic;

namespace RIAPP.DataService.Core.Types
{
    /// <summary>Collects the method signatures exposed to a client.</summary>
    public class MethodsList : List<MethodDescription>
    {
        /// <summary>Creates an empty collection of signatures.</summary>
        public MethodsList()
        {
        }

        /// <summary>Initializes the collection from the supplied method descriptors.</summary>
        /// <param name="items">Method descriptors to include.</param>
        public MethodsList(IEnumerable<MethodDescription> items) :
            base(items)
        {
        }
    }
}

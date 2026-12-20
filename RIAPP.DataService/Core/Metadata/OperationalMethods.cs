using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System.Linq;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Indexes row handlers by set and operation kind.</summary>
    public class OperationalMethods : MultiMap<string, MethodInfoData>
    {
        /// <summary>Finds the handler for a set operation.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="methodType">Kind of operation to locate.</param>
        /// <returns>Its reflected descriptor or null when unregistered.</returns>
        public MethodInfoData GetMethod(string dbSetName, MethodType methodType)
        {
            System.Collections.Generic.IEnumerable<MethodInfoData> list = this[dbSetName];
            return list.Where(m => m.MethodType == methodType).FirstOrDefault();
        }
    }
}
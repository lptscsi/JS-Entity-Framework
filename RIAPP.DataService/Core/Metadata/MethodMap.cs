using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System.Collections.Generic;
using System.Linq;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>Indexes query and invocation descriptors by set and name.</summary>
    public class MethodMap : MultiMap<string, MethodDescription>
    {
        /// <summary>Lists queries exposed by a set.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <returns>The matching query descriptors.</returns>
        public IEnumerable<MethodDescription> GetQueryMethods(string dbSetName)
        {
            return this[dbSetName].Where(m => m.GetMethodData().MethodType == MethodType.Query);
        }

        /// <summary>Lists directly invocable service methods.</summary>
        /// <returns>The invocation descriptors.</returns>
        public IEnumerable<MethodDescription> GetInvokeMethods()
        {
            return this[""].Where(m => m.GetMethodData().MethodType == MethodType.Invoke);
        }

        /// <summary>Looks up a named query on a set.</summary>
        /// <param name="dbSetName">Metadata name of the entity set.</param>
        /// <param name="queryName">Name of the registered read method.</param>
        /// <returns>The descriptor or null if absent.</returns>
        public MethodDescription GetQueryMethod(string dbSetName, string queryName)
        {
            IEnumerable<MethodDescription> list = GetQueryMethods(dbSetName);
            return list.Where(m => m.methodName == queryName).FirstOrDefault();
        }

        /// <summary>Looks up a directly invocable method.</summary>
        /// <param name="methodName">Registered method name.</param>
        /// <returns>The descriptor or null if absent.</returns>
        public MethodDescription GetInvokeMethod(string methodName)
        {
            IEnumerable<MethodDescription> list = GetInvokeMethods();
            return list.Where(m => m.methodName == methodName).FirstOrDefault();
        }
    }
}
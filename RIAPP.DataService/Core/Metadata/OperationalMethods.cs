using RIAPP.DataService.Core.Types;
using RIAPP.DataService.Utils;
using System.Linq;

namespace RIAPP.DataService.Core.Metadata
{
    /// <summary>
    /// Методы для выполнения операций сервиса данных
    /// </summary>
    public class OperationalMethods : MultiMap<string, MethodInfoData>
    {
        /// <summary>
        /// Возвращает <see cref="MethodInfoData"/>
        /// </summary>
        /// <param name="dbSetName"></param>
        /// <param name="methodType"></param>
        /// <returns></returns>
        public MethodInfoData GetMethod(string dbSetName, MethodType methodType)
        {
            System.Collections.Generic.IEnumerable<MethodInfoData> list = this[dbSetName];
            return list.Where(m => m.MethodType == methodType).FirstOrDefault();
        }
    }
}